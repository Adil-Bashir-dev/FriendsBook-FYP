function EmptyState({ icon: Icon, title, text }) {
  return (
    <div className="px-4 py-6 text-center">
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-violet-50 text-violet-600">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </span>
      <p className="mt-3 text-sm font-semibold text-slate-900">{title}</p>
      {text ? <p className="mt-1 text-xs leading-5 text-slate-500">{text}</p> : null}
    </div>
  );
}

export default EmptyState;
