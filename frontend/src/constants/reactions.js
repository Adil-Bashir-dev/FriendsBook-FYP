// Ids and fields must match backend/src/common/constants/reaction.constants.ts.
export const REACTIONS = [
  { id: 'like', field: 'likes', emoji: '👍', label: 'Like' },
  { id: 'love', field: 'loves', emoji: '❤️', label: 'Love' },
  { id: 'smile', field: 'smiles', emoji: '😁', label: 'Smile' },
];

export const reactionById = (id) => REACTIONS.find((reaction) => reaction.id === id) || null;
