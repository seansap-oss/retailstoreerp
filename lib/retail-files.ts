import ExcelJS from 'exceljs';

type Grid = string[][];

export function downloadFile(name:string, parts:BlobPart[], type:string) {
  const url=URL.createObjectURL(new Blob(parts,{type}));
  const anchor=document.createElement('a');
  anchor.href=url;
  anchor.download=name;
  anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export async function workbookDownload(name:string, headers:string[], rows:(string|number)[][]) {
  const workbook=new ExcelJS.Workbook();
  const sheet=workbook.addWorksheet('ManiKunj');
  sheet.columns=headers.map(header=>({header,width:Math.max(15,header.length+4)}));
  sheet.getRow(1).font={bold:true};
  sheet.views=[{state:'frozen',ySplit:1}];
  sheet.addRows(rows);
  downloadFile(name,[await workbook.xlsx.writeBuffer() as unknown as ArrayBuffer],'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

function parseCsv(text:string) {
  const rows:Grid=[];
  let row:string[]=[];
  let field='';
  let quoted=false;
  for(let index=0;index<text.length;index++) {
    const char=text[index];
    if(char==='"') {
      if(quoted&&text[index+1]==='"') {field+='"';index++;}
      else quoted=!quoted;
    } else if(!quoted && (char===',' || char==='\n' || char==='\r')) {
      row.push(field.trim());field='';
      if(char!==',') {rows.push(row);row=[];if(char==='\r'&&text[index+1]==='\n')index++;}
    } else field+=char;
  }
  if(quoted) throw new Error('A CSV value contains an unclosed quote.');
  rows.push([...row,field.trim()]);
  return rows;
}

export async function readStockWorkbook(file:File) {
  if(file.size>2_000_000) throw new Error('Split the workbook into files smaller than 2 MB.');
  let grid:Grid=[];
  if (/\.csv$/i.test(file.name)) grid=parseCsv((await file.text()).replace(/^\uFEFF/,''));
  else if (/\.xlsx$/i.test(file.name)) {
    const workbook=new ExcelJS.Workbook();
    await workbook.xlsx.load(await file.arrayBuffer());
    const sheet=workbook.worksheets[0];
    if (!sheet || sheet.rowCount>501 || sheet.columnCount>40) throw new Error('Use the first worksheet with up to 500 rows and 40 columns.');
    sheet.eachRow({includeEmpty:true},row=>grid.push(Array.from({length:sheet.columnCount},(_,index)=>row.getCell(index+1).text.trim())));
  } else throw new Error('Choose a .xlsx or .csv file.');
  const [head,...rows]=grid;
  if(!head?.some(Boolean) || head.length>40 || rows.length>500 || rows.some(row=>row.length>40)) throw new Error('Use a header row and up to 500 rows and 40 columns.');
  return {head,rows:rows.map((row,index)=>({row,number:index+2})).filter(value=>value.row.some(Boolean))};
}
