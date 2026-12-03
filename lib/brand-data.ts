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
  {id:'demo-christmas-new-year',text:'🎄 Christmas to New Year • 10% off selected styles',active:true,sample:true},
  {id:'demo-new-year-fit',text:'✨ New year, new fit • Discover the festive edit',active:true,sample:true},
  {id:'demo-hot-item',text:'🔥 Hot item • Levi’s Denim Trucker',active:true,sample:true},
  {id:'demo-louis-philippe',text:'👔 Louis Philippe • 20% off selected styles',active:true,sample:true},
  {id:'demo-suitcase',text:'🧳 Spend over ₹5,000 and get a suitcase',active:true,sample:true},
];
