// Both shader programs use the same pair of overlapping beams.
export const HEADLIGHT_GLSL=`
  float headlightBeam(vec3 position,vec3 car,vec2 forward,float slope){
    vec2 delta=position.xz-car.xz;
    float ahead=dot(delta,forward);
    if(ahead<=-.75||ahead>=140.)return 0.;
    float depth=max(0.,ahead);
    float across=abs(delta.x*forward.y-delta.y*forward.x);
    // For symmetric falloff, the closer lamp is enough to find the stronger beam.
    float fromLamp=abs(across-(.65+depth*.10));
    float spread=1.-smoothstep(1.35+depth*.105,3.75+depth*.36,fromLamp);
    float range=smoothstep(-.75,4.8,ahead)*(1.-smoothstep(34.,140.,ahead));
    float elevation=abs(position.y-car.y-ahead*slope);
    float height=1.-smoothstep(1.4,7.8,elevation);
    float spill=1.-smoothstep(2.,11.+depth*.58,across);
    return range*(spread*height*.79+spill*.21*(1.-smoothstep(2.,12.,elevation)));
  }
`;
