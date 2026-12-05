// Leaflet and its stylesheet, loaded only by MapView and only when a map is shown, so the
// rest of the app does not carry it. Leaflet 1.9 (BSD-2-Clause), as v1 used, bundled here
// instead of loaded from a CDN.
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export default L;
