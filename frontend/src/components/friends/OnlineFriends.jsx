import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { loadFriends } from '../../features/friends/friendsSlice';
import { nameInitials } from '../../utils/nameInitials';
import ProfileImage from '../ProfileImage';

/** Same width as the xl: classes below. */
const WIDE = '(min-width: 80rem)';

/** Fills the empty side of wide screens, using the presence the app already receives. */
function OnlineFriends() {
  const dispatch = useDispatch();
  const friends = useSelector((state) => state.friends.friends);
  const presence = useSelector((state) => state.chat.presenceByUser);
  const online = friends.filter((friend) => presence[friend.id] === 'online');

  useEffect(() => {
    if (window.matchMedia(WIDE).matches) dispatch(loadFriends());
  }, [dispatch]);

  return (
    <aside
      aria-label="Online friends"
      className="fixed left-[calc(50%+25.5rem)] top-36 hidden max-h-[calc(100vh-10rem)] w-48 overflow-y-auto rounded-2xl bg-white p-4 ring-1 ring-slate-200 xl:block"
    >
      <h2 className="text-sm font-semibold text-slate-900">Online friends</h2>
      {online.length === 0 ? (
        <p className="mt-2 text-xs leading-5 text-slate-500">No friends are online right now.</p>
      ) : (
        <ul className="mt-3 space-y-1">
          {online.map((friend) => (
            <li key={friend.id}>
              <Link
                to={`/messages?friend=${friend.id}`}
                className="-mx-2 flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-800 hover:bg-slate-100"
              >
                <span className="relative shrink-0">
                  <ProfileImage
                    src={friend.profilePicture}
                    className="h-8 w-8 rounded-full object-cover"
                  >
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700">
                      {nameInitials(friend.fullName)}
                    </span>
                  </ProfileImage>
                  <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-[var(--fb-success)] ring-2 ring-[var(--fb-surface)]" />
                </span>
                <span className="truncate">{friend.fullName}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}

export default OnlineFriends;
