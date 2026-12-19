# RELAUNCH

One launcher for all your games. Add a game once, launch it from here.

## Run it

1. Install Node.js (https://nodejs.org, the LTS version).
2. Open a terminal in this folder and run:

```
npm install
npm start
```

## Make a real installer (.exe)

```
npm run dist
```

The installer appears in the `dist` folder.

## Adding games

- **Add game** button, or drag a game's `.exe` / shortcut onto the window.
- **Program file**: launches the game directly. Launch options (like `-windowed`) are optional.
- **Launcher link**: starts a game through its own launcher, so Steam, Epic and similar games work too.
  - Steam: `steam://rungameid/APPID` (the APPID is the number in the game's store page URL)
  - Epic: `com.epicgames.launcher://apps/NAME?action=launch&silent=true`
- Optional cover image per game. Favorites, search, sorting and play time are built in.

## Notes

- Play time is tracked for games started as a program file. Games started through a launcher link can't be timed, because RELAUNCH only hands them off.
- Your library is stored in your user profile (Electron's `userData` folder), not in this project folder, so updating the app never wipes it.
