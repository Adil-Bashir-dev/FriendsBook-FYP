function Alert({ type = 'error', message }) {
  if (!message) return null;

  const styles =
    type === 'success'
      ? 'bg-emerald-50 text-emerald-800 ring-emerald-200'
      : type === 'info'
        ? 'bg-sky-50 text-sky-800 ring-sky-200'
        : 'bg-rose-50 text-rose-800 ring-rose-200';

  return (
    <div className={`mb-4 rounded-lg px-3 py-2 text-sm ring-1 ${styles}`}>
      {message}
    </div>
  );
}

export default Alert;
