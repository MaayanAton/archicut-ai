import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GTAOShader } from 'three/examples/jsm/shaders/GTAOShader.js';
import { knows, softContact, turnContact } from './contact';

const material = (fragmentShader = GTAOShader.fragmentShader) =>
  new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.clone(GTAOShader.uniforms), vertexShader: GTAOShader.vertexShader, fragmentShader });

describe('contact shadows', () => {
  it('knows the shader of the three.js in use', () => expect(knows(GTAOShader.fragmentShader)).toBe(true));

  it('fades a surface out with its distance, in both directions, and takes its directions from uTurn', () => {
    const m = material();
    softContact(m);
    expect(m.fragmentShader.match(/1\. - smoothstep\(0\.40, 1\., length\(viewDelta\) \/ thickness\)/g)).toHaveLength(2);
    expect(m.fragmentShader).toContain('uniform vec3 uTurn;');
    expect(m.fragmentShader).toContain('noiseResolution + uTurn.xy');
    expect(m.fragmentShader).toContain('* uTurn.z)');
  });

  it('leaves another shader alone', () => {
    const m = material('void main() {}');
    softContact(m);
    expect(m.fragmentShader).toBe('void main() {}');
    turnContact(m, 3, 0.2);
  });

  it('brings every direction to every pixel in 25 frames, and stands still in a moving view', () => {
    const m = material();
    softContact(m);
    const turn = m.uniforms.uTurn.value as THREE.Vector3;
    const seen = new Set<string>();
    for (let k = 1; k <= 25; k++) { turnContact(m, k, k / 25); seen.add(`${turn.x.toFixed(2)} ${turn.y.toFixed(2)}`); expect(Math.abs(turn.z - 1)).toBeLessThan(0.201); }
    expect(seen.size).toBe(25);
    turnContact(m, 0);
    expect(turn.toArray()).toEqual([0, 0, 1]);
  });
});
