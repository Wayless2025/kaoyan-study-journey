// Shared optical depth for surface lighting, clouds and sky. Each lookup decodes
// three integrated density columns, indexed by altitude and angle above the horizon.
export const earthOptics = `
  uniform sampler2D earthDepth;
  const vec3 earthRayleigh=vec3(37.0,86.5,211.0);
  const vec3 earthAerosol=vec3(25.5);
  const vec3 earthOzone=vec3(4.1,10.4,1.1);

  float earthHorizon(float altitude) {
    float r=1.+altitude;
    return -sqrt(max(0.,1.-1./(r*r)));
  }

  vec3 earthColumn(float altitude, float cosine) {
    float horizon=earthHorizon(altitude);
    vec2 gradient=sqrt(clamp(vec2((cosine-horizon)/(1.-horizon),altitude/.021),0.,1.));
    vec2 uv=(vec2(159.,95.)*gradient+.5)/vec2(160.,96.);
    return (exp2(texture2D(earthDepth,uv).rgb*8.)-1.)/640.;
  }

  vec3 earthTransmission(vec3 columns) {
    return exp(-earthRayleigh*columns.x-earthAerosol*columns.y/.9-earthOzone*columns.z);
  }
`;
