// Combine the editor into one offline, double-clickable HTML file.
const fs=require('node:fs')
const path=require('node:path')
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8')
const html=read('index.html')
  .replace(/<link rel="stylesheet" href="([a-z.]+)">/g,(_,file)=>'<style>'+read(file)+'</style>')
  .replace(/<script src="([a-z.]+)"><\/script>/g,(_,file)=>'<script>\n'+read(file)+'\n</script>')
fs.writeFileSync(path.join(__dirname,'豆绘.html'),html)
