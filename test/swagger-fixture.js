// Optional local comparison. Install the pinned fixture builds as described in README.md.
import {writeFile} from 'node:fs/promises';
const paths = {};
for(let i=1;i<=100;i++){
  paths['/routes/'+i] = {get:{tags:['Timetable'],summary:'View scheduled departures for route '+i,
    responses:{200:{description:'Departures'}}}};
}
const spec = {openapi:'3.0.0',info:{title:'Transit API',version:'1.0.0',description:'Local benchmark with 100 read-only operations.'},paths};
for (const [pkg,version] of [['old-ui','5.11.0'],['new-ui','5.17.14']]) {
  const dir = './node_modules/'+pkg;
  await writeFile('reports/swagger-fixture/Swagger-'+version+'.html',`<!doctype html>
<meta charset="utf-8"><title>Transit</title>
<meta http-equiv="Content-Security-Policy" content="connect-src 'none'">
<link rel="stylesheet" href="${dir}/swagger-ui.css"><style>body{margin:0}</style>
<div id="app"></div><script src="${dir}/swagger-ui-bundle.js"></script>
<script>SwaggerUIBundle({spec:${JSON.stringify(spec)},dom_id:'#app',validatorUrl:null,supportedSubmitMethods:[]});</script>`);
}
