const trialsWithTurnaround=new Set([
  'momiji','happogahara','enna','sadamine','tsuchisaka','tsukuba',
  'yabitsu','nagao','nanamagari','turnpike','tsubaki'
]);

const directions={
  'atsuro-momiji':'uphill','toru-momiji':'downhill',
  'daiki-happogahara':'downhill','sakai-happogahara':'uphill',
  'keisuke-enna':'uphill','tachi-enna':'downhill-uphill',
  'nobuhiko-sadamine':'downhill','kyoko-sadamine':'uphill',
  'aikawa-tsuchisaka':'uphill','ichijo-tsuchisaka':'downhill',
  godfoot:'uphill-downhill','godhand-campaign':'downhill',
  'kobayakawa-yabitsu':'uphill','omiya-yabitsu':'downhill',
  'hideo-nagao':'uphill','kai-nagao':'downhill',
  'ikeda-nanamagari':'uphill','hiroya-nanamagari':'downhill',
  'rin-turnpike':'downhill','ryosuke-turnpike':'uphill',
  'go-hojo':'uphill','shinji-campaign':'downhill',
  'takumi-project':'downhill','keisuke-project':'uphill'
};

const levels={'keisuke-enna':4,'tachi-enna':5};
const usuiLaps={'trial-usui':2,'iketani-usui':1,'mako-campaign':2};

export function withCampaignFormat(event){
  const id=event.baseId||event.id;
  const direction=event.kind==='trial'&&trialsWithTurnaround.has(event.chapter)?'downhill-uphill':directions[id];
  return {...event,...(direction?{direction}:{}),
    ...(usuiLaps[id]?{laps:usuiLaps[id],direction:'circuit'}:{}),
    ...(levels[id]?{level:levels[id]}:{})};
}

export function campaignRaceOptions(stage){
  const direction=stage?.direction;
  const options=stage?.laps?{laps:stage.laps}:{};
  if(direction==='uphill'||direction==='uphill-downhill')options.reverse=true;
  if(direction?.includes('-')){
    options.roundTrip=true;
    options.turnControl='assisted';
  }
  if(options.reverse||options.roundTrip)options.gradePhysics=true;
  return options;
}

export function campaignDirectionLabel(stage,closed){
  return ({uphill:'Subida',downhill:'Bajada','uphill-downhill':'Subida → Bajada',
    'downhill-uphill':'Bajada → Subida',circuit:'Circuito · Normal'})[stage?.direction]
    ||(closed?'Circuito · Normal':'Bajada');
}

export function campaignTimingVersion(stage,base){
  const {roundTrip,reverse,laps}=campaignRaceOptions(stage);
  return roundTrip||reverse||stage?.chapter==='usui'&&laps>1?base+':'+stage.direction+':'+(laps||1):base;
}
