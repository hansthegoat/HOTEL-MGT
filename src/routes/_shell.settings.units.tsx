import { createFileRoute } from '@tanstack/react-router';
import { InventorySettings } from '@/features/settings/InventorySettings';
export const Route=createFileRoute('/_shell/settings/units')({head:()=>({meta:[{title:'Settings · Units — Serene Court'},{name:'description',content:'Serene Court settings · units configuration and audit controls.'},{property:'og:title',content:'Settings · Units — Serene Court'},{property:'og:description',content:'Serene Court settings · units configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <InventorySettings kind="units"/>;}
