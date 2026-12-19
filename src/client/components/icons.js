const paths={
 pulse:'M1 12h6l3-7 4 14 3-7h6',
 bell:'M5 11V9a7 7 0 0 1 14 0v2c0 3 2 4 2 6H3c0-2 2-3 2-6M10 20q2 3 4 0',
 archive:'M3 4h18v5H3zM5 9v11h14V9M10 13h4',
 exportFile:'M4 11v9h16v-9M12 15V3M7 8l5-5 5 5',
 importFile:'M4 13v7h16v-7M12 3v12M7 10l5 5 5-5',

 historyLink:'M3 4v6h6M3.4 10a9 9 0 1 1 1.1 7M12 7v5l3.5 2',
 meal:'M4 3v6q3 4 6 0V3M7 3v18M19 21V3q-5 3-5 10h5',
 liftA:'M2 10v4m3-8v12m3-10v8m0-4h8m0-4v8m3-10v12m3-8v4',
 run:'M14 4a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M4 11l4-4 5 1 4 4h4M13 8l-4 6 6 2-1 5M9 14l-2 5H2',
 weight:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2M7 9q5-5 10 0m-5 3 2-4',
 settings:'M2 6h10m5 0h5M2 12h3m5 0h12M2 18h11m5 0h4M17 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M10 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M18 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
 prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',down:'M6 9l6 6 6-6',
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',check:'M4 12l5 5L20 6',
 goals:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
 flame:'M12 2c1 6-6 6-4 12-2-1-3-3-3-4-4 10 8 16 13 8 4-6-1-12-6-16Z'
}
function icon(k,size=21){
 return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="${paths[k==='liftB'?'liftA':k]}"/></svg>`
}

export {icon}
