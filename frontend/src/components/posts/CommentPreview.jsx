/** The newest comment under a post or reel. Opens the same comments popup as the counter. */
function CommentPreview({ comment, count, onOpen }) {
  if (!comment || !count) return null;
  return (
    <button
      type="button"
      className="mt-3 block w-full rounded-lg bg-slate-50 px-3 py-2 text-left text-sm hover:bg-slate-100"
      onClick={onOpen}
    >
      <span className="line-clamp-2 break-words text-slate-700">
        <span className="font-semibold text-slate-900">{comment.author?.fullName || 'User'}</span>{' '}
        {comment.content}
      </span>
      <span className="mt-0.5 block text-xs text-slate-500">
        {count > 1 ? `View all ${count} comments` : 'View comment'}
      </span>
    </button>
  );
}

export default CommentPreview;
