/** Quiet grey shapes while numbers arrive. They stay hidden for the first moment, so fast pages never flash. */
export const Wait=({rows=3}:{rows?:number})=><div className="wait-box" role="status" aria-label="Getting your numbers">{Array.from({length:rows},(_,i)=><i key={i}/>)}</div>;
