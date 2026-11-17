import { createFileRoute } from '@tanstack/react-router';
import { SettingsHub } from '@/features/settings/SettingsHub';
export const Route=createFileRoute('/_shell/settings/')({head:()=>({meta:[{title:'Settings · Index — Megalos Charis Inn'},{name:'description',content:'Megalos Charis Inn settings · index configuration and audit controls.'},{property:'og:title',content:'Settings · Index — Megalos Charis Inn'},{property:'og:description',content:'Megalos Charis Inn settings · index configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <SettingsHub/>;}
