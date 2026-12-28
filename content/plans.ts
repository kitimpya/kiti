/** Kiti's prices, once. The pricing page, home page, comparisons and structured data all read this. Yearly is ten months. */
export type Plan={name:string;who:string;price:number;sites:string;visits:string;best?:boolean};
export const PLANS:Plan[]=[
  {name:'Duka',who:'For one shop or a new business',price:500,sites:'1 website',visits:'5,000 visits a month'},
  {name:'Biashara',who:'For a business that runs ads',price:1200,sites:'5 websites',visits:'50,000 visits a month',best:true},
  {name:'Agency',who:'For agencies with many clients',price:3000,sites:'30 websites',visits:'300,000 visits a month'}];
export const TRIAL='14-day free trial. No card required.',FROM=PLANS[0]!.price;
