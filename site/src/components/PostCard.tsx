import React from 'react';

// A post's card (brand/cards.py) at the head of the post: both drawings,
// the reader's theme showing its own (custom.css hides the other by its
// #gh-...-mode-only mark). The files are served under names that change
// with their contents, so a card that is drawn again is not held back by
// a browser's or the CDN's cache; /img/blog/<slug>.png stays as well,
// for the post's og:image.
export default function PostCard({slug}: {slug: string}): React.ReactElement {
  const light = require(`@site/static/img/blog/${slug}.png`).default;
  const dark = require(`@site/static/img/blog/${slug}-dark.png`).default;
  return (
    <>
      <img className="e-card" src={`${light}#gh-light-mode-only`} alt=""
           width={1200} height={630} />
      <img className="e-card" src={`${dark}#gh-dark-mode-only`} alt=""
           width={1200} height={630} />
    </>
  );
}
