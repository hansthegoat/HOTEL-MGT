import { createFileRoute } from '@tanstack/react-router';
import { InventorySettings } from '@/features/settings/InventorySettings';
export const Route=createFileRoute('/_shell/settings/unit-types')({head:()=>({meta:[{title:'Settings · Unit-Types — Megalos Charis Inn'},{name:'description',content:'Megalos Charis Inn settings · unit-types configuration and audit controls.'},{property:'og:title',content:'Settings · Unit-Types — Megalos Charis Inn'},{property:'og:description',content:'Megalos Charis Inn settings · unit-types configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <InventorySettings kind="types"/>;}
