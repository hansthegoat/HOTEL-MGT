import { createFileRoute } from '@tanstack/react-router';
import { InventorySettings } from '@/features/settings/InventorySettings';
export const Route=createFileRoute('/_shell/settings/sources')({head:()=>({meta:[{title:'Settings · Sources — Megalos Charis Inn'},{name:'description',content:'Megalos Charis Inn settings · sources configuration and audit controls.'},{property:'og:title',content:'Settings · Sources — Megalos Charis Inn'},{property:'og:description',content:'Megalos Charis Inn settings · sources configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <InventorySettings kind="sources"/>;}
