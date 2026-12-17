import {stripTypeScriptTypes} from 'node:module';
import {mkdirSync,readdirSync,readFileSync,writeFileSync,copyFileSync,existsSync} from 'node:fs';
mkdirSync('dist',{recursive:true});
for(const file of readdirSync('src').filter(f=>f.endsWith('.ts'))){const source=readFileSync('src/'+file,'utf8');writeFileSync('dist/'+file.replace(/\.ts$/,'.js'),stripTypeScriptTypes(source,{mode:'strip'}));}
for(const file of ['index.html','styles.css'])if(existsSync(file))copyFileSync(file,'dist/'+file);
console.log('Built dist/');
