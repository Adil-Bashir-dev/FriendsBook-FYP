export function withUpdatedUser(person, user) {
  if (!person || !user?.id || person.id !== user.id) return person;
  return {
    ...person,
    fullName: user.fullName,
    profilePicture: user.profilePicture ?? null,
    profileVisibility: user.profileVisibility ?? person.profileVisibility,
  };
}
