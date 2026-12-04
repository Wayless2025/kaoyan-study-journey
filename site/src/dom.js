export function el(tag, text='', cls='') {
  const node=document.createElement(tag);
  if(text) node.textContent=text;
  if(cls) node.className=cls;
  return node;
}
export function link(text,url) {
  const node=el('a',text); node.href=url; return node;
}
export function score(record) {
  if (record.score===null) return '—';
  if (record.max===null) return `${record.score} 分`;
  return `${record.score}/${record.max}`;
}
export function beijingDay() {
  return new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
}
export function daysBetween(a,b) {
  return Math.round((Date.parse(b)-Date.parse(a))/86_400_000);
}
