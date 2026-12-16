import { MailService } from './mail.service';

describe('MailService (Brevo)', () => {
  const realFetch = global.fetch;
  let fetchMock: jest.Mock;

  const build = (settings: Record<string, string> = {}) => {
    const config: Record<string, string> = {
      'mail.brevoApiKey': 'test-key',
      'mail.from': 'FriendsBook <sender@example.com>',
      ...settings,
    };
    return new MailService({ get: (key: string) => config[key] } as never);
  };
  const request = () => {
    const [url, options] = fetchMock.mock.calls[0] as [
      string,
      { headers: Record<string, string>; body: string },
    ];
    return {
      url,
      headers: options.headers,
      body: JSON.parse(options.body) as Record<string, unknown>,
    };
  };

  beforeEach(() => {
    fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: () => Promise.resolve({ messageId: '<id-1@brevo>' }),
    });
    global.fetch = fetchMock;
  });

  afterEach(() => {
    global.fetch = realFetch;
  });

  it('sends the OTP through the Brevo API with MAIL_FROM as sender', async () => {
    await build().sendOtpEmail('user@example.com', '123456', 'registration');

    const { url, headers, body } = request();
    const from = { name: 'FriendsBook', email: 'sender@example.com' };
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(headers['api-key']).toBe('test-key');
    expect(body).toMatchObject({
      sender: from,
      replyTo: from,
      to: [{ email: 'user@example.com' }],
      subject: 'FriendsBook - Email Verification OTP',
    });
    expect(body.textContent).toContain('123456');
    expect(body.htmlContent).toContain('123456');
  });

  it('accepts a MAIL_FROM without a name', async () => {
    await build({ 'mail.from': 'sender@example.com' }).sendOtpEmail(
      'user@example.com',
      '123456',
      'password_reset',
    );
    expect(request().body.sender).toEqual({ email: 'sender@example.com' });
  });

  it('sends the text-only welcome email with a safe HTML copy', async () => {
    await build().sendWelcomeEmail('user@example.com', '<b>Ali</b>');
    const { body } = request();
    expect(body.textContent).toContain('Hi <b>Ali</b>,');
    expect(body.htmlContent).toContain('Hi &lt;b&gt;Ali&lt;/b&gt;,<br>');
  });

  it('reports a rejected email without revealing the key', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 401,
      json: () =>
        Promise.resolve({ code: 'unauthorized', message: 'Key not found' }),
    });
    const sending = build().sendOtpEmail('a@example.com', '123456', 'x');
    await expect(sending).rejects.toThrow(
      'Brevo rejected the email: HTTP 401 unauthorized Key not found',
    );
    await expect(sending).rejects.not.toThrow('test-key');
  });

  it('reports an unreachable service', async () => {
    fetchMock.mockRejectedValue(new Error('fetch failed'));
    await expect(
      build().sendWelcomeEmail('a@example.com', 'Ali'),
    ).rejects.toThrow('Brevo could not be reached: fetch failed');
  });

  it('sends nothing without a key', async () => {
    const service = build({ 'mail.brevoApiKey': '' });
    await service.sendOtpEmail('a@example.com', '123456', 'registration');
    await service.sendWelcomeEmail('a@example.com', 'Ali');
    await expect(
      service.sendModerationNoticeEmail('a@example.com', {
        fullName: 'Ali',
        contentLabel: 'post',
        categoryLabel: 'Hate speech',
        explanation: '',
        contentRemoved: true,
        accountSuspended: false,
      }),
    ).resolves.toEqual({ accepted: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  const suspension = {
    fullName: 'Ali',
    contentLabel: 'story',
    categoryLabel: 'Violent content',
    explanation: 'Content that depicts or encourages violence.',
    contentRemoved: true,
    accountSuspended: true,
  };

  it('tells the author the account is suspended for a Community Guidelines violation', async () => {
    await expect(
      build().sendModerationNoticeEmail('user@example.com', suspension),
    ).resolves.toEqual({ accepted: true, messageId: '<id-1@brevo>' });
    const { body } = request();
    expect(body.to).toEqual([{ email: 'user@example.com' }]);
    expect(body.subject).toBe('FriendsBook - Your account has been suspended');
    expect(body.textContent).toContain(
      'suspended because of this Community Guidelines violation',
    );
    expect(body.htmlContent).toContain('Your account is temporarily suspended');
    expect(body.htmlContent).toContain('Violent content');
  });

  it.each([
    [401, false],
    [400, false],
    [429, true],
    [503, true],
  ])('HTTP %i from Brevo: retryable is %s', async (status, retryable) => {
    fetchMock.mockResolvedValue({
      ok: false,
      status,
      json: () => Promise.resolve({}),
    });
    await expect(
      build().sendModerationNoticeEmail('a@example.com', suspension),
    ).rejects.toMatchObject({ retryable });
  });

  it('does not allow a retry after a timeout, because Brevo may have the email', async () => {
    fetchMock.mockRejectedValue(new DOMException('timed out', 'TimeoutError'));
    await expect(
      build().sendModerationNoticeEmail('a@example.com', suspension),
    ).rejects.toMatchObject({ retryable: false });
  });

  it.each([
    [['delivered', 'requests'], 'delivered'],
    [['hardBounces', 'requests'], 'failed'],
    [['requests'], 'unconfirmed'],
    [undefined, 'unconfirmed'],
  ])('reads delivery events %j as %s', async (events, state) => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve(
          events ? { events: events.map((event) => ({ event })) } : {},
        ),
    });
    await expect(
      build().getDeliveryState('<id-1@brevo>'),
    ).resolves.toMatchObject({ state });
  });
});
