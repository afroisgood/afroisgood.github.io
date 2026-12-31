// 讓顯示卡少做白工：three 內建的打光對每個像素都把每一盞燈算完，照不到的也算。
// 這裡改掉它的兩段程式（只影響這個 3D 店面，網站其他地方沒有用 three），畫出來的樣子不變。
import * as THREE from 'three';

const swap = (name, from, to) => { const old = THREE.ShaderChunk[name]; if (old.includes(to)) return; if (!old.includes(from)) throw new Error('three 改版了，savings.js 要跟著改：' + name); THREE.ShaderChunk[name] = old.replaceAll(from, to); };

// 照不到（超出範圍、在光束外、背對著光）就跳過，影子也不用查
swap('lights_fragment_begin', 'RE_Direct( directLight, geometryPosition', 'if ( directLight.visible && dot( geometryNormal, directLight.direction ) > 0.0 ) RE_Direct( directLight, geometryPosition');
swap('lights_fragment_begin', '( directLight.visible && receiveShadow )', '( directLight.visible && receiveShadow && dot( geometryNormal, directLight.direction ) > 0.0 )');

// 影子的邊緣原本查 16 次影子圖來柔化，改成查 4 次
{
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment, from = chunk.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )'), to = chunk.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )');
  if (from < 0 || to < from) throw new Error('three 改版了，savings.js 要跟著改：影子');
  THREE.ShaderChunk.shadowmap_pars_fragment = chunk.slice(0, from) + `#elif defined( SHADOWMAP_TYPE_PCF_SOFT )
			vec2 dot1 = 1.0 / shadowMapSize, at = shadowCoord.xy * shadowMapSize - 0.5, f = fract( at ); at = ( floor( at ) + 0.5 ) * dot1;
			shadow = mix(
				mix( texture2DCompare( shadowMap, at, shadowCoord.z ), texture2DCompare( shadowMap, at + vec2( dot1.x, 0.0 ), shadowCoord.z ), f.x ),
				mix( texture2DCompare( shadowMap, at + vec2( 0.0, dot1.y ), shadowCoord.z ), texture2DCompare( shadowMap, at + dot1, shadowCoord.z ), f.x ), f.y );
		` + chunk.slice(to);
}
