import {readFileSync,writeFileSync} from 'node:fs';
import './build.mjs';
const order=['data','underground','engine','render','underground-ui','main'];
let code='const modules = Object.create(null);\n';
for(const name of order){
 let src=readFileSync('dist/'+name+'.js','utf8');
 src=src.replace(/import\s*\{([\s\S]*?)\}\s*from\s*['"]\.\/([^'"]+)\.js['"];?/g,(_m,bindings,file)=>'const {'+bindings.split(',').map(x=>x.trim()).filter(Boolean).join(',')+'}=modules['+JSON.stringify(file)+'];');
 const exports=[];
 src=src.replace(/export\s+(const|class|function)\s+([A-Za-z_$][\w$]*)/g,(_m,kind,id)=>{exports.push(id);return kind+' '+id;});
 // Multi-declaration exported constants in engine are handled explicitly.
 if(name==='engine')exports.push('H','CELL','COLS','ROWS');
 if(name==='underground')exports.push('UNDER_ROWS');
 code+='modules['+JSON.stringify(name)+']=(()=>{\n'+src+'\nreturn {'+exports.join(',')+'};})();\n';
}
const html=readFileSync('dist/index.html','utf8').replace('<link rel="stylesheet" href="styles.css">','<style>'+readFileSync('dist/styles.css','utf8')+'</style>').replace('<script type="module" src="main.js"></script>','<script type="module">'+code.replace(/<\/script/gi,'<\\/script')+'</script>');
writeFileSync('dist/ant-empire.html',html);
console.log('Built dist/ant-empire.html (single-file offline preview)');
