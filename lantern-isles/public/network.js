// 直连和合集反向代理共用页面所在目录，不能让子路径跳回平台首页。
export function socketURL(params){
  const url=new URL('./',location.href)
  url.protocol=location.protocol==='https:'?'wss:':'ws:'
  url.search=params.toString()
  return url
}

// 浏览器禁用存储时仍能玩，并可在本页短暂掉线后重新入座。
const memory=new Map()
export function read(key,area='localStorage'){
  try{return window[area].getItem(key)??memory.get(key)}catch{return memory.get(key)}
}
export function save(key,value,area='localStorage'){
  if(value==null)memory.delete(key)
  else memory.set(key,value)
  try{
    if(value==null)window[area].removeItem(key)
    else window[area].setItem(key,value)
  }catch{}
}
