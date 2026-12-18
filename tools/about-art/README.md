# About-page pictures

`make.js` + `scenes.js` draw the five pixel-art pictures on the About page
(`public/img/about-budget-track.webp`, `about-my-wish`, `about-aspiration`, `about-recharge`, `about-live-tracking`).
All wording lives in `scenes.js`, so a typo is fixed by editing the text there and running the script again:

```
cd tools/about-art
npm install playwright
mkdir preview
node make.js preview ../../public/img
```

Text is drawn on the exact pixel grid of the font, so letters stay sharp. Fonts and icons:
Press Start 2P by CodeMan38 (SIL Open Font License), icons from Font Awesome Free (CC BY 4.0).
