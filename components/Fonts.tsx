/** Asks for the two main fonts straight away, so titles do not change shape while the page opens. */
export const Fonts=()=><>{['onest','mona'].map(f=><link key={f} rel="preload" href={`/fonts/${f}.woff2`} as="font" type="font/woff2" crossOrigin="anonymous"/>)}</>;
