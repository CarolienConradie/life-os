import type { Edge, EdgeRecord } from 'react-native-safe-area-context';

/**
 * The edges a SafeAreaView pads, with every edge named.
 *
 * Pass this to `edges` instead of a list. On native, a list means "these
 * edges and no others". On web, react-native-safe-area-context 5.6 pads every
 * edge a list leaves out (its default mode is "additive"), so `edges={[]}` and
 * `edges={['top']}` both padded all four. In the iPhone home-screen app that
 * put a 34pt empty band above the tab bar, the height of the home indicator.
 * Naming all four edges means the same thing on every platform.
 */
export function safeEdges(...edges: Edge[]): EdgeRecord {
  const mode = (edge: Edge) => (edges.includes(edge) ? 'additive' : 'off');
  return { top: mode('top'), right: mode('right'), bottom: mode('bottom'), left: mode('left') };
}
