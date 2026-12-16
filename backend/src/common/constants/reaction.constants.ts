/** The reactions a post can get. `field` is the list of user ids on the post. */
export const REACTIONS = {
  like: { field: 'likes', notice: 'liked your post 👍', done: 'Post liked.' },
  love: { field: 'loves', notice: 'loved your post ❤️', done: 'Post loved.' },
  smile: {
    field: 'smiles',
    notice: 'reacted to your post 😁',
    done: 'Reaction added.',
  },
} as const;

export type ReactionType = keyof typeof REACTIONS;

export const REACTION_TYPES = Object.keys(REACTIONS) as ReactionType[];
