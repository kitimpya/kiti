const TITLES=['See where your traffic comes from','See which ads bring you customers'];
/** Two titles that take turns, word by word. Screen readers get both once; with reduced motion the first one stays. */
export const Titles=()=><h1><span className="sr">{TITLES.join('. ')}</span><span className="turns" aria-hidden="true">{TITLES.map((t,n)=><span key={t} className={'t'+(n+1)}>{t.split(' ').map((w,i)=><span key={i}><i style={{animationDelay:i*70+'ms'}}>{w}</i>{' '}</span>)}</span>)}</span></h1>;
