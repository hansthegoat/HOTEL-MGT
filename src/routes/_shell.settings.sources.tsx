import { createFileRoute } from '@tanstack/react-router';
import { InventorySettings } from '@/features/settings/InventorySettings';
export const Route=createFileRoute('/_shell/settings/sources')({head:()=>({meta:[{title:'Settings · Sources — Serene Court'},{name:'description',content:'Serene Court settings · sources configuration and audit controls.'},{property:'og:title',content:'Settings · Sources — Serene Court'},{property:'og:description',content:'Serene Court settings · sources configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <InventorySettings kind="sources"/>;}
