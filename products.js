/* ==========================================================
   SHOP SCRAMBLE: PRODUCT LIST  (edit me!)
   ----------------------------------------------------------
   This is the only file you need to edit to change products.
   - cat:   which shelf it goes on: books, apps, music, fonts, games
   - title: the name drawn on the product and read aloud
   - kind:  a short word shown under the title (optional)
   - link:  OPTIONAL real web link. Items with a link get a
            "Shop the real thing" button on the end-of-level shelf.
            Leave it out (or set to "") for no link.
   Garden Font can be renamed once the real name is known.
   ========================================================== */
window.SHOP = {
  categories: [
    { id: 'books', name: 'Books', color: '#e8705f' },
    { id: 'apps',  name: 'Apps',  color: '#4aa8e8' },
    { id: 'music', name: 'Music', color: '#a46be0' },
    { id: 'fonts', name: 'Fonts', color: '#f2a93b' },
    { id: 'games', name: 'Games', color: '#4cbf86' }
  ],

  products: [
    // ---- BOOKS ----
    { cat: 'books', title: 'The Mirror That Ate the Hotel', kind: 'Novel',
      link: 'https://a.co/d/0atLWG3R', linkText: 'The Mirror That Ate the Hotel on Amazon' },

    // ---- APPS ----
    { cat: 'apps', title: 'StayGreen', kind: 'App' },
    { cat: 'apps', title: 'Hippocampus Gym', kind: 'App' },
    { cat: 'apps', title: 'CalmPaws', kind: 'App' },
    { cat: 'apps', title: 'CalmPaws Canine Kitchen', kind: 'App' },
    { cat: 'apps', title: 'CalmPaws DooTube', kind: 'App' },
    { cat: 'apps', title: 'CalmPaws Travel Buddy', kind: 'App' },
    { cat: 'apps', title: 'SmileStream Radio', kind: 'App' },

    // ---- MUSIC ----
    { cat: 'music', title: 'Oxygen You', kind: 'Song' },
    { cat: 'music', title: "So Here's to Fairy Tales", kind: 'Song' },
    { cat: 'music', title: 'Embrace of Eternity', kind: 'Song' },
    { cat: 'music', title: 'The Taste of Freedom', kind: 'Song' },
    { cat: 'music', title: 'Einstein', kind: 'Song' },
    { cat: 'music', title: 'Ghost in the Mirror', kind: 'Song' },
    { cat: 'music', title: 'Backroads and Barstools', kind: 'Song' },
    { cat: 'music', title: 'Press Play On Spotify', kind: 'Song' },

    // ---- FONTS ----
    { cat: 'fonts', title: 'Angel Bear', kind: 'Font' },
    { cat: 'fonts', title: 'Garden Font', kind: 'Font' },  // real name TBD; rename this title when known

    // ---- GAMES ----
    { cat: 'games', title: 'Sizzle & Story', kind: 'Game',
      link: 'https://smiles2322-cmd.github.io/sizzle-and-story/', linkText: 'Play Sizzle & Story' },
    { cat: 'games', title: "Hemmi's Island Splash", kind: 'Game',
      link: 'https://smiles2322-cmd.github.io/hemmis-island-splash/', linkText: "Play Hemmi's Island Splash" }
  ],

  // One link per whole shelf (shown on the end-of-level shelf when that shelf is in the level)
  shelfLinks: {
    music: { url: 'https://open.spotify.com/search/Tammy%20Michelli', text: 'Listen on Spotify' }
  }
};
