import { useState } from 'react';

/**
 * A profile picture. Shows `children` (the person's initials) when there is none or its file
 * cannot be loaded. The failure belongs to that address, so a new picture is tried again.
 */
function ProfileImage({ src, className, children }) {
  const [failedSrc, setFailedSrc] = useState(null);
  if (!src || failedSrc === src) return children;
  return (
    <img src={src} alt="" className={className} onError={() => setFailedSrc(src)} />
  );
}

export default ProfileImage;
