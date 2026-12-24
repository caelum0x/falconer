/** The sign from look/sign.svg: a falcon in its dive inside the ring of the glove. The ring takes the page's text colour. */
export const RING_PATH = 'M51.53 17.61A25.5 25.5 0 1 1 12.47 17.61';
export const FALCON_PATH =
  'M32 49 C28 46 25.5 43 25.5 38.5 C17 34 11.5 22 13 5 C17.5 17 22.5 22.5 28.5 23.5 C29 19.5 30 17.5 32 15.5 C34 17.5 35 19.5 35.5 23.5 C41.5 22.5 46.5 17 51 5 C52.5 22 47 34 38.5 38.5 C38.5 43 36 46 32 49Z';

export function Mark({size = 28}: {size?: number}) {
  return (
    <svg width={size} height={size} viewBox="2 2 60 60" aria-hidden>
      <path d={RING_PATH} fill="none" stroke="var(--ring)" strokeWidth="5.5" strokeLinecap="round" />
      <path d={FALCON_PATH} fill="var(--fc-amber)" />
    </svg>
  );
}
