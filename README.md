# LUMEN

Two games made of light, in one app:

- **Tetris** (`/`): classic and relax modes
- **Merge** (`/merge/`): drop numbered blocks, merge equal ones into the next power of two

👉 [Live demo](https://volter2pl.github.io/tetris/)

## Code layout

The games share how they look and sound, never their rules. Neither imports from the other.

| | Tetris | Merge | Shared |
|---|---|---|---|
| Rules | `src/lib/tetris` | `src/lib/merge` | |
| State | `src/store/tetrisStore.ts` | `src/store/mergeStore.ts` | |
| Screen and controls | `src/components/tetris` | `src/components/merge` | `src/components/ui`, `src/hooks` |
| 3D scene | `TetrisStage.tsx` | `MergeStage.tsx` | `src/components/canvas` |
| Sound | | | `src/lib/audio` |

An unfinished game is kept in `localStorage` (`src/lib/savedGame.ts`, `src/hooks/useSavedGame.ts`) and comes back paused
when the app is opened again. Raise `VERSION` there when the saved shape changes.

Graphics and battery settings are in `src/store/graphicsStore.ts`; both games share them. How often the scene is drawn
is decided in `src/components/canvas/pace.ts`.

The break reminder ("Cyfrowy dobrostan") and the session it measures are in `src/store/breakStore.ts`;
`src/hooks/useBreakReminder.ts` connects it to a game.

Coin rewards and booster prices of Merge are in `src/lib/merge/economy.ts`.

Merge has a bot: a neural network that learned by trial and error, in `ml/merge` (see the README there). In the game,
`src/lib/merge/ai` runs it in the browser with the weights from `public/merge-bot.bin`, and
`src/components/merge/useMergeBot.ts` plays the demo and makes single moves for the player. Once it has helped, only the
score from before its first move can become the record (`countedScore` in the store).

Run the tests with `npm test`. GitHub Actions runs them on every push to any branch.

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
