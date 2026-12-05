import orientation from './body-orientation.json' with {type:'json'};

// NASA/JPL Table 1, 1800–2050. a in AU, angles in degrees, rates per Julian century.
const elements = {
  math: [[.38709927,.20563593,7.00497902,252.25032350,77.45779628,48.33076593],
    [.00000037,.00001906,-.00594749,149472.67411175,.16047689,-.12534081]],
  english: [[1.00000261,.01671123,-.00001531,100.46457166,102.93768193,0],
    [.00000562,-.00004392,-.01294668,35999.37244981,.32327364,0]],
  politics: [[1.52371034,.09339410,1.84969142,-4.55343205,-23.94362959,49.55953891],
    [.00001847,.00007882,-.00813131,19140.30268499,.44441088,-.29257343]],
  computing: [[9.53667594,.05386179,2.48599187,49.95424423,92.59887831,113.66242448],
    [-.00125060,-.00050991,.00193609,1222.49362201,-.41897216,-.28867794]],
};

const J2000 = Date.UTC(2000,0,1,12);
const degree = Math.PI / 180;
export const obliquity = 23.4392911*degree;
export const astronomicalUnitKm = 149597870.7;
export const chartUnitsPerAU = 14.6;
const tau = 2 * Math.PI;
const wrap = (angle) => angle - tau * Math.floor((angle + Math.PI) / tau);
// Noon in Beijing is 04:00 UTC. The fixed conversion is valid for the
// 2026–2028 reference series at the currently known UTC leap-second offset.
export const orbitDay = (date) => (Date.parse(date + 'T04:00:00Z') - J2000 + 69184) / 86400000;
export const utcFromTdb = (days) => J2000/1000+days*86400-69.184;
export const tdbFromUtc = (seconds) => (seconds-J2000/1000+69.184)/86400;
export const orbitCalendarDate = (days) => new Date(J2000+days*86400000-69184+8*3600000).toISOString().slice(0,10);

export const physicalBodies = {
  math: { radiusKm:2439.4, gravity:22031.87, j2:.0000503, tilt:.034 * degree, displayAxis:26 },
  english: { radiusKm:6378.137, gravity:398600.44, j2:.00108263, tilt:23.439 * degree, displayAxis:51 },
  politics: { radiusKm:3396.19, gravity:42828.38, j2:.00196045, tilt:25.19 * degree, displayAxis:75 },
  // Convert the Cassini coefficient from its 60330 km reference radius.
  computing: { radiusKm:60268, gravity:37931207.8, j2:.016290573*(60330/60268)**2, tilt:26.73 * degree, displayAxis:139 },
};
export const saturnRingBounds = [74510,140580].map((km)=>km/physicalBodies.computing.radiusKm);

const polynomial=([offset,rate,quadratic],time)=>offset+time*(rate+time*quadratic);

// NAIF PCK00011 uses Julian centuries for pole and phase terms, and days for the meridian.
export function rotationAngles(id, days) {
  const {ra,dec,pm,terms}=orientation[id];
  const century=days/36525;
  let alpha=polynomial(ra,century),delta=polynomial(dec,century),meridian=polynomial(pm,days);
  for(const term of terms) {
    const phase=polynomial(term,century)*degree;
    const sine=Math.sin(phase);
    alpha+=term[3]*sine;
    delta+=term[4]*Math.cos(phase);
    meridian+=term[5]*sine;
  }
  return [alpha*degree,delta*degree,wrap(meridian*degree)];
}

export function eccentricAnomaly(mean, eccentricity) {
  const normalized = wrap(mean);
  let anomaly = normalized;
  for (let i=0;i<8;i++) {
    const change = (anomaly - eccentricity * Math.sin(anomaly) - normalized) / (1 - eccentricity * Math.cos(anomaly));
    anomaly -= change;
    if (Math.abs(change) < 1e-12) break;
  }
  return anomaly;
}

export function heliocentric(id, days, meanOverride, target = {}) {
  const [base,rate] = elements[id];
  const century = days / 36525;
  const a = base[0] + rate[0]*century;
  const e = base[1] + rate[1]*century;
  const inclination = (base[2]+rate[2]*century)*degree;
  const longitude = (base[3]+rate[3]*century)*degree;
  const perihelion = (base[4]+rate[4]*century)*degree;
  const node = (base[5]+rate[5]*century)*degree;
  const E = eccentricAnomaly(meanOverride ?? longitude-perihelion,e);
  const x = a*(Math.cos(E)-e), y = a*Math.sqrt(1-e*e)*Math.sin(E);
  const argument = perihelion-node;
  const along = x*Math.cos(argument)-y*Math.sin(argument);
  const across = x*Math.sin(argument)+y*Math.cos(argument);
  target.x = along*Math.cos(node)-across*Math.cos(inclination)*Math.sin(node);
  target.y = across*Math.sin(inclination);
  target.z = -(along*Math.sin(node)+across*Math.cos(inclination)*Math.cos(node));
  target.semiMajorAU = a;
  return target;
}

export function sampledOrbit(series, id, days, target = {}) {
  const interval=series.step;
  const steps=(days-series.start)/interval;
  const start=Math.floor(steps);
  const rows=series[id];
  if(start<0 || start>=rows.length-1) return null;
  const [a,b]=[rows[start],rows[start+1]];
  const t=steps-start;
  const power2=t*t, power3=power2*t;
  let coordinate;
  if(start>=2 && start+3<rows.length) {
    const weight=power3*(10+t*(-15+6*t));
    const leftVelocity=(t+power3*(-6+t*(8-3*t)))*interval;
    const rightVelocity=power3*(-4+t*(7-3*t))*interval;
    const leftAcceleration=.5*power2*(1-t)**3*interval**2;
    const rightAcceleration=.5*power3*(1-t)**2*interval**2;
    const acceleration=(sample,axis)=>{
      const column=axis+3;
      return (-rows[sample+2][column]+8*rows[sample+1][column]-8*rows[sample-1][column]+rows[sample-2][column])/(12*interval);
    };
    coordinate=(i)=>a[i]+(b[i]-a[i])*weight+a[i+3]*leftVelocity+b[i+3]*rightVelocity
      +acceleration(start,i)*leftAcceleration+acceleration(start+1,i)*rightAcceleration;
  } else {
    const weight=power2*(3-2*t);
    const left=t*(1-t)*(1-t)*interval;
    const right=power2*(t-1)*interval;
    coordinate=(i)=>a[i]+(b[i]-a[i])*weight+a[i+3]*left+b[i+3]*right;
  }
  target.x=coordinate(0);
  target.y=coordinate(2);
  target.z=-coordinate(1);
  target.semiMajorAU=elements[id][0][0]+elements[id][1][0]*days/36525;
  return target;
}

export function satellitePeriod(gravity, radiusKm) {
  return tau * Math.sqrt(radiusKm ** 3 / gravity) / 86400;
}

// First-order secular drift of the orbital plane and line of apsides.
export function satellitePrecession(j2, axisInRadii, eccentricity, inclination, periodDays) {
  const polar = Math.cos(inclination);
  const factor = 1.5*j2*(tau/periodDays)/(axisInRadii*(1-eccentricity**2))**2;
  return {nodeRate:-factor*polar,apsisRate:.5*factor*(5*polar*polar-1)};
}

// Area covered by two projected discs. Normalize by the radius of the Sun
// so the same calculation applies to both a planetary eclipse and a transit.
export function eclipseLight(separation, angularOccluder, angularSun) {
  if (separation >= angularOccluder+angularSun) return 1;
  const radius=angularOccluder/angularSun;
  if (separation <= Math.abs(angularOccluder-angularSun)) return Math.max(0,1-radius*radius);
  const distance=separation/angularSun;
  const offset=((distance-radius)*(distance+radius)+1)/(2*distance);
  const other=distance-offset;
  const height=Math.sqrt(Math.max(0,1-offset*offset));
  const cap=(angle)=>angle<.16
    ? angle**3*(2/3-angle*angle*(2/15-angle*angle*4/315))
    : angle-Math.sin(angle)*Math.cos(angle);
  const area=cap(Math.atan2(height,offset))+radius*radius*cap(Math.atan2(height,other));
  return Math.max(0,Math.min(1,1-area/Math.PI));
}

export function moonPosition(orbit, elapsedDays, target, frameDays=elapsedDays) {
  const E=eccentricAnomaly(orbit.phase+tau*elapsedDays/orbit.periodDays,orbit.eccentricity);
  const radialX=orbit.radius*(Math.cos(E)-orbit.eccentricity);
  const radialZ=orbit.radius*Math.sin(E)*Math.sqrt(1-orbit.eccentricity**2);
  const apsis=orbit.apsisRate*frameDays;
  const cosine=Math.cos(apsis), sine=Math.sin(apsis);
  const x=radialX*cosine-radialZ*sine;
  const z=radialX*sine+radialZ*cosine;
  const rotated=z*Math.cos(orbit.tilt);
  const node=orbit.node+orbit.nodeRate*frameDays;
  const nodeCos=Math.cos(node), nodeSin=Math.sin(node);
  target.x=x*nodeCos-rotated*nodeSin;
  target.y=z*Math.sin(orbit.tilt);
  target.z=-(x*nodeSin+rotated*nodeCos);
  return target;
}
