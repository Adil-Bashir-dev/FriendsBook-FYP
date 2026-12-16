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
    fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 201 });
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
    ).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
