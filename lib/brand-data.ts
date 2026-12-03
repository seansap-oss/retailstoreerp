import type { Catalog } from './model';

type Brand = Catalog['brands'][number];
function mark(id: string, name: string, color: string, options: Partial<Pick<Brand, 'featured' | 'logo' | 'logoBackground'>> = {}): Brand {
  return {id,name,color,active:true,logo:`/media/brands/${id}.png`,...options};
}

export const storeBrands: Brand[] = [
  mark('levis',"Levi's",'#C8102E',{logo:'/media/levis.png',featured:true}),
  mark('nike','Nike','#161616',{logo:'/media/nike.png',featured:true}),
  mark('crocs','Crocs','#366C17',{featured:true}),
  mark('louis-philippe','Louis Philippe','#17171C',{featured:true}),
  mark('allen-solly','Allen Solly','#071C6E',{featured:true}),
  mark('adidas','Adidas','#161616'),
  mark('arrow','Arrow','#765923'),
  mark('blackberrys','Blackberrys','#544129'),
  mark('calvin-klein','Calvin Klein','#171717'),
  mark('campus','Campus','#AA2931'),
  mark('clarks','Clarks','#202020'),
  mark('colorplus','ColorPlus','#1B4F36'),
  mark('dollar','Dollar','#8D1F2B',{logoBackground:'#941B2F'}),
  mark('enamor','Enamor (Women)','#A80062'),
  mark('hm','H&M','#C9002B'),
  mark('hrx','HRX','#AE1F25'),
  mark('hush-puppies','Hush Puppies','#6E482D'),
  mark('jack-jones','Jack & Jones','#171717'),
  mark('jockey','Jockey','#171717'),
  mark('levis-innerwear',"Levi's Innerwear",'#C8102E',{logo:'/media/levis.png'}),
  mark('lux-cozi','Lux Cozi','#252567'),
  mark('park-avenue','Park Avenue','#171717'),
  mark('pepe-jeans','Pepe Jeans','#242424'),
  mark('peter-england','Peter England','#16334D'),
  mark('puma','Puma','#171717'),
  mark('raymond','Raymond','#AF1E2D'),
  mark('red-tape','Red Tape','#B31D2B'),
  mark('reebok','Reebok','#BA142A'),
  mark('roadster','Roadster','#4B3A2C'),
  mark('rupa','Rupa','#BD1729'),
  mark('skechers','Skechers','#15528C'),
  mark('sparx','Sparx','#A1300D'),
  mark('tommy-hilfiger','Tommy Hilfiger','#182B4A'),
  mark('us-polo-innerwear','U.S. Polo Assn. Innerwear','#23365C'),
  mark('van-heusen','Van Heusen','#84552F'),
  mark('van-heusen-innerwear','Van Heusen Innerwear','#84552F',{logo:'/media/brands/van-heusen.png'}),
  mark('woodland','Woodland','#0F502E'),
  mark('zara','Zara','#191919'),
  mark('zivame','Zivame (Women)','#AA325A'),
];

export const sampleTickers: Catalog['tickers'] = [
  {id:'demo-christmas-new-year',text:'🎄 Christmas edit · 10% off selected styles',color:'#8A1427',active:true,sample:true},
  {id:'demo-new-year-fit',text:'✨ New year, new fit',color:'#39216A',active:true,sample:true},
  {id:'demo-hot-item',text:'🔥 Hot pick · Levi’s Denim Trucker',color:'#771B12',active:true,sample:true},
  {id:'demo-louis-philippe',text:'👔 Louis Philippe · 20% off select styles',color:'#122B62',active:true,sample:true},
  {id:'demo-suitcase',text:'🧳 Spend over ₹5,000 and get a suitcase',color:'#164329',active:true,sample:true},
  {id:'demo-sneakers',text:'👟 Sneaker spotlight · Step into the edit',color:'#303037',active:true,sample:true},
  {id:'demo-denim',text:'💙 Denim picks · Find your fit',color:'#142B57',active:true,sample:true},
  {id:'demo-club',text:'🎁 Discount Club · 5% off your next shop after ₹5,000',color:'#262227',active:true,sample:true},
  {id:'demo-early-access',text:'⏰ Club preview · Christmas offers a day early',color:'#5B226E',active:true,sample:true},
  {id:'demo-second-edit',text:'♻️ Second Edit · Give great fits another life',color:'#11472E',active:true,sample:true},
];
