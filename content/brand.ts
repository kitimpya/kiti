/** Kiti's colours. The first two are the logo. `on` is the text colour that is easy to read on it. */
export const COLOURS:{name:string;hex:string;use:string;on:'dark'|'light'}[]=[
  {name:'Deep green',hex:'#053B25',use:'Logo, buttons and big areas',on:'light'},
  {name:'Bar green',hex:'#B0F07B',use:'The outside bars of the logo',on:'dark'},
  {name:'Lime',hex:'#C2FD75',use:'Highlights. Dark text only',on:'dark'},
  {name:'Leaf',hex:'#70C748',use:'Charts and small marks',on:'dark'},
  {name:'Sun',hex:'#F6B51E',use:'A warning, in small amounts',on:'dark'},
  {name:'Mist',hex:'#F3F5F1',use:'Page backgrounds',on:'dark'},
  {name:'Ink',hex:'#0C1F16',use:'Text',on:'light'}];
export const rgb=(h:string)=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)).join(', ');
export const SHORT='Kiti is website analytics made in Kenya. It shows which county, ad or search each customer came from.';
export const LONG='Kiti is website analytics made in Kenya. It shows where each visitor came from, which county they are in, and whether they called, sent a WhatsApp or paid by M-Pesa or card through Paystack. It is made for shops, agents and agencies who want to know which ads bring customers. Plans start at KES 500 a month.';
