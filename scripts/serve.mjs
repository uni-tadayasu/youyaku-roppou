import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve('dist');
const args=process.argv.slice(2);
const portArg=args.indexOf('--port');
const port=Number(process.env.PORT||process.env.SITES_PORT||(portArg>=0?args[portArg+1]:3000));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.ico':'image/x-icon','.webmanifest':'application/manifest+json','.xml':'application/xml','.txt':'text/plain; charset=utf-8','.m4a':'audio/mp4'};
const server=http.createServer(async(req,res)=>{
 try{const u=new URL(req.url,'http://localhost');if(u.pathname==='/'){res.writeHead(302,{Location:'/youyaku-roppou/'});res.end();return;}
 let p=decodeURIComponent(u.pathname).replace(/^\/youyaku-roppou\//,'/');
 let file=path.resolve(root,`.${p}`);if(!file.startsWith(root+path.sep)&&file!==root){res.writeHead(403);res.end();return;}
 let stat;try{stat=await fs.stat(file);}catch{}
 if(stat?.isDirectory())file=path.join(file,'index.html');
 let data;try{data=await fs.readFile(file);}catch{res.statusCode=404;file=path.join(root,'404.html');data=await fs.readFile(file);}
 res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.setHeader('Cache-Control','no-store');
 if(path.extname(file)==='.m4a'&&res.statusCode!==404){
  res.setHeader('Accept-Ranges','bytes');
  const range=req.headers.range;
  if(range){
   const match=/^bytes=(\d*)-(\d*)$/.exec(range);
   const start=match?(match[1]?Number(match[1]):Math.max(0,data.length-Number(match[2]))):NaN;
   const end=match&&match[1]&&match[2]?Math.min(data.length-1,Number(match[2])):data.length-1;
   if(!match||(!match[1]&&!match[2])||!Number.isSafeInteger(start)||start> end||start>=data.length){res.writeHead(416,{'Content-Range':`bytes */${data.length}`});res.end();return;}
   res.statusCode=206;res.setHeader('Content-Range',`bytes ${start}-${end}/${data.length}`);data=data.subarray(start,end+1);
  }
 }
 res.setHeader('Content-Length',data.length);res.end(req.method==='HEAD'?undefined:data);
 }catch{res.writeHead(500);res.end('Server error');}
});
server.listen(port,'0.0.0.0',()=>console.log(`Local application ready on port ${port}`));
