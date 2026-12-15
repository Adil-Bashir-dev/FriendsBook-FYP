/** Holds a page's Alerts above the content, so a message no longer pushes the page down. */
function Toasts({ children }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[65] flex flex-col items-center px-4 sm:bottom-4 [&>*]:max-w-md [&>*]:shadow-xl">
      {children}
    </div>
  );
}

export default Toasts;
