import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// The weather forecast page as reworked in 1.7.6 (issue #407): what a visitor wants first,
// nothing computed that describes no real place, and nothing loaded before it is wanted. Since
// 2.1.0 it is three views (Public, Industry, Forecasters) under a hazards pane all three share.

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (file) => fs.readFileSync(path.join(repoRoot, file), 'utf8');
const html = read('views/forecast_weather.html');
const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
const script = read('public/js/forecast_weather.js');
const layers = read('public/js/mapLayers.js');
// Every element that belongs to a view: [tag as written, its data-views].
const viewed = [...main.matchAll(/<(?:section|div)\b[^>]*\bdata-views="([^"]*)"[^>]*>/g)].map((m) => ({ tag: m[0], views: m[1].split(' ') }));

describe('weather forecast page', () => {
    test('runs top to bottom: hazards, the view tabs, town forecasts, the Basin in profile, the snow line, the map, then the forecasters\' charts', () => {
        const order = ['id="weather-hazards"', 'id="weather-view-tabs"', 'id="town-forecast"', 'id="basin-profile"', 'id="snow-level"',
            'id="gefs-outlook"', 'id="weather-map-section"', 'id="gefs-ensemble"']
            .map((marker) => main.indexOf(marker));
        expect(order.every((index) => index > -1)).toBe(true);
        expect([...order].sort((a, b) => a - b)).toEqual(order);
    });

    test('has three views, Public first, in the site\'s one tab style', () => {
        const tabs = main.slice(main.indexOf('id="weather-view-tabs"'), main.indexOf('id="weather-view-panel"'));
        expect(main).toMatch(/<div class="dashboard-tabs weather-views" id="weather-view-tabs" role="tablist"/);
        expect([...tabs.matchAll(/data-view="([a-z]+)"[^>]*>([^<]+)</g)].map((m) => [m[1], m[2]])).toEqual([
            ['public', 'Public'], ['industry', 'Industry'], ['forecasters', 'Forecasters'],
        ]);
        expect([...tabs.matchAll(/aria-selected="(true|false)"/g)].map((m) => m[1])).toEqual(['true', 'false', 'false']);
        expect(tabs.match(/role="tab"/g)).toHaveLength(3);
        expect(main).toMatch(/id="weather-view-panel" role="tabpanel" aria-labelledby="weather-view-public"/);
        // weatherViews.js runs before the scripts that draw, so a section is hidden before it is filled.
        expect(html.indexOf('/public/js/weatherViews.js')).toBeGreaterThan(-1);
        expect(html.indexOf('/public/js/weatherViews.js')).toBeLessThan(html.indexOf('/public/js/llmText.js'));
    });

    test('the page source is the Public view: a section of another view starts hidden', () => {
        expect(viewed.length).toBeGreaterThanOrEqual(6);
        for (const { tag, views } of viewed) {
            expect(views.every((view) => ['public', 'industry', 'forecasters'].includes(view))).toBe(true);
            expect(/\shidden>$/.test(tag)).toBe(!views.includes('public'));
        }
        // What each view holds.
        const viewsOf = (id) => viewed.find(({ tag }) => tag.includes(`id="${id}"`)).views;
        expect(viewsOf('town-forecast')).toEqual(['public', 'industry']);
        expect(viewsOf('basin-profile')).toEqual(['industry', 'forecasters']);
        expect(viewsOf('snow-level')).toEqual(['industry', 'forecasters']);
        expect(viewsOf('weather-map-section')).toEqual(['industry', 'forecasters']);
        expect(viewsOf('gefs-outlook')).toEqual(['industry']);
        expect(viewsOf('gefs-ensemble')).toEqual(['forecasters']);
        // The hazards pane is above the views and on all of them.
        expect(main).not.toMatch(/id="weather-hazards"[^>]*data-views/);
        expect(main.indexOf('id="weather-hazards"')).toBeLessThan(main.indexOf('id="weather-view-panel"'));
    });

    test('the LLM text follows the view: one tier at a time, Public in the page source', () => {
        expect(main).toMatch(/id="weather-llm" data-llm-placement="weather\.discussion" data-llm-follows-view data-llm-tier="public"[^>]* hidden>/);
        expect(main).not.toMatch(/id="weather-llm"[^>]*data-views/);
        expect(read('public/js/weatherViews.js')).toMatch(/block\.dataset\.llmTier = VIEW_TIER\[view\]/);
    });

    test('computes no Basin-wide average and invents no update time', () => {
        for (const text of [html, script]) {
            expect(text).not.toMatch(/Basin Average|basin-average|temperature-range|trend-indicator/);
            expect(text).not.toMatch(/Next Update|next-update-time/);
            expect(text).not.toMatch(/Forecast Snapshots|Current Summary|Model Information/);
        }
        // The old "next update" was the run time plus one hour.
        expect(script).not.toMatch(/setUTCHours\(/);
        expect(script).not.toMatch(/computeTrendText|updateForecastSnapshots|updateWeatherSummary/);
    });

    test('says times in Mountain time on the map, not UTC', () => {
        expect(script).toContain("from './mountainTime.js'");
        expect(script).not.toMatch(/formatDateUTC|formatIsoTimestamp/);
    });

    test('the 1.5 MB model run is fetched when the reader reaches the map: never on load, never on the Public view', () => {
        expect(script).toMatch(/whenNear\(document\.getElementById\('weather-map-section'\), startMap\)/);
        expect(read('public/js/whenNear.js')).toMatch(/new IntersectionObserver/);
        // Nothing but whenNear starts the map, and nothing but startMap sets it up or asks for a run.
        expect(script.match(/\bstartMap\b/g)).toHaveLength(2);                // its definition and the whenNear call
        expect(script.match(/\bsetupWeatherMap\(\)/g)).toHaveLength(2);       // its definition and one call
        expect(script.match(/\binitializeSurfaceForecasts\(\)/g)).toHaveLength(2);
        expect(main).toContain('The map loads when you scroll to it.');
        // On Public the map's section is hidden, and a hidden element is never "near": the
        // observer does not fire for it. A change of view only measures a map that exists.
        expect(main).toMatch(/id="weather-map-section"[^>]*data-views="industry forecasters" hidden>/);
        const onView = script.slice(script.indexOf("addEventListener('weatherview'"), script.indexOf('// For a wall screen'));
        expect(onView).toMatch(/if \(!section \|\| !weatherMap\) return;/);
        expect(onView).toMatch(/weatherMap\.invalidateSize\(\)/);
        expect(onView).toMatch(/if \(section\.hidden\) \{\s*stopPlaying\(\);/);
        // On the views that have the map, the panes above it hold a height before their data
        // arrives. If they started short the map would be on screen at load and the run fetched
        // every time.
        const css = read('public/css/weather-panes.css');
        expect(css).toMatch(/\.weather-hazards\s*\{\s*min-height:\s*\d+rem;/);
        expect(css).toMatch(/\.town-forecast\s*\{\s*min-height:\s*[3-9]\d+rem;/);
        const charts = read('public/css/weather-charts.css');
        expect(charts).toMatch(/\.basin-profile\s*\{\s*min-height:\s*[2-9]\d+rem;/);
        expect(charts).toMatch(/\.snow-level\s*\{\s*min-height:\s*[2-9]\d+rem;/);
    });

    test('a hidden section stays hidden whatever display its own rule sets', () => {
        expect(read('public/css/weather-views.css')).toMatch(/\.weather-view-panel \[data-views\]\[hidden\],[^{]*\{\s*display:\s*none;/);
    });

    test('the GEFS ensemble is drawn by the site: a two-week pair on Industry, every variable on Forecasters', () => {
        expect(main).toMatch(/<section class="gefs-charts pane" id="gefs-outlook"[^>]*data-views="industry" hidden>/);
        expect(main).toMatch(/<section class="gefs-charts pane" id="gefs-ensemble"[^>]*data-views="forecasters" hidden>/);
        expect(main).toMatch(/<h2 id="gefs-outlook-title">The next two weeks<\/h2>/);
        // It is one point for the Basin, and the Industry view says so beside a place picker.
        expect(main).toMatch(/For the Basin as a whole, not the place chosen above/);
        // The charts start empty, with words in place of a chart until there is one.
        expect(main).toMatch(/<div class="gefs-chart" id="gefs-outlook-chart"><\/div>/);
        expect(main).toMatch(/<div class="gefs-chart" id="gefs-ensemble-chart"><\/div>/);
        expect(main).toMatch(/<ul class="chart-legend" id="gefs-outlook-legend" hidden>/);
        expect(html).toContain('/public/js/gefsCharts.js');
    });

    test('the GEFS charts ask for two answers, each only when its chart is reached', () => {
        const gefs = read('public/js/gefsCharts.js');
        expect(gefs.match(/fetch\('[^']+'/g)).toEqual(["fetch('/api/weather-forecast/gefs'", "fetch('/api/weather-forecast/gefs/members'"]);
        expect(gefs).toMatch(/whenNear\(section, \(\) => start\(withMembers\)\)/);
        // Nothing but whenNear starts them: both sections are hidden on Public, so Public asks for neither.
        expect(gefs.match(/\bstart\(/g)).toHaveLength(2);     // its definition and the whenNear call
        // The 31 runs are for the Forecasters view only.
        expect(gefs).toMatch(/\['gefs-outlook', INDUSTRY_PAIR, false\]/);
        expect(gefs).toMatch(/if \(membersWanted\) loadMembers\(\);/);
    });

    test('rain and snow, day by day: inside the Industry view\'s two weeks, asked for only when reached (John, 12 Dec 2026)', () => {
        const outlook = main.slice(main.indexOf('id="gefs-outlook"'), main.indexOf('id="weather-map-section"'));
        expect(outlook).toMatch(/<div class="gefs-precip" id="gefs-precip">/);
        expect(outlook).toMatch(/<h3 class="gefs-precip-title" id="gefs-precip-title">Rain and snow, day by day<\/h3>/);
        expect(outlook).toMatch(/<div class="gefs-chart" id="gefs-precip-chart"><\/div>/);
        // The table sits behind a closed disclosure, shown only once there are counts.
        expect(outlook).toMatch(/<details class="hazard-more chart-table" id="gefs-precip-numbers" hidden>/);
        // A count of runs, never a chance.
        expect(outlook).not.toMatch(/chance|probab|percent/i);
        expect(html).toContain('/public/js/gefsPrecip.js');
        const precip = read('public/js/gefsPrecip.js');
        expect(precip.match(/fetch\('[^']+'/g)).toEqual(["fetch('/api/weather-forecast/gefs/precip'"]);
        // Only whenNear starts it: the section is hidden on Public and Forecasters, so they never ask.
        expect(precip).toMatch(/whenNear\(root, \(\) => \{\s*load\(\);/);
        expect(precip.match(/\bload\(\)/g)).toHaveLength(2);     // its definition and the whenNear call
    });

    test('the producer\'s chart images, and the viewer that showed them, are gone', () => {
        for (const text of [html, script, read('public/css/forecast_weather.css'), read('public/css/weather-panes.css')]) {
            expect(text).not.toMatch(/meteogram|ensemble-charts|expert-drawer|fullscreen-btn|modal-close/i);
        }
        expect(main).not.toMatch(/<img\b/);
        expect(script).not.toMatch(/innerHTML|\/api\/static\/images/);
        // No page script asks for a whole directory's listing any more.
        for (const file of ['forecast_weather.js', 'gefsCharts.js', 'townForecast.js', 'weatherHazards.js']) {
            expect(read(`public/js/${file}`)).not.toMatch(/\/api\/filelist/);
        }
    });

    test('snow on the map is a total since the run began, never a rate', async () => {
        // The file's snowfall_1h_mm is a running total (public/js/hrrrFields.js). Until 1.7.6 the
        // map and its notes showed it as inches per hour: 20 in/hr in the Uintas on 19 Nov 2026.
        const { METRIC_SCALES, SCALES, layerByKey } = await import('../../public/js/mapLayers.js');
        const snow = layerByKey('snowfall_1h_mm');
        expect(snow).toMatchObject({ label: 'Snow since the run began', runningTotal: true });
        expect(SCALES[snow.scale].unit).toBe('in');
        expect(METRIC_SCALES[snow.scale].unit).toBe('cm');
        expect(script).toMatch(/snowLabel\(mmToIn\(snowTotal\), \{ units \}\)\} since this run began, somewhere on the map/);
        for (const text of [script, layers]) {
            expect(text).not.toMatch(/sliceFieldForHour\(payload, 'snowfall_1h_mm'/);
        }
    });

    test('the map is one picture of colour bands, drawn in the browser from the run already fetched', () => {
        // Until 1.7.7 it was 1,368 circle markers, redrawn every hour.
        expect(script).not.toMatch(/circleMarker/);
        expect(script).toMatch(/rasterise\(values, rows, cols, RASTER_FACTOR, scale, colours/);
        expect(script).toMatch(/fitGrid\(surfaceState\.payload\.grid\)/);
        // Changing layer or hour asks the server for nothing: one fetch per run, then a cache.
        expect(script.match(/fetch\(`\$\{API_FORECASTS\}\/\$\{filename\}`\)/g)).toHaveLength(1);
        expect(script).toMatch(/surfaceState\.cache\.set\(filename, payload\)/);
        expect(html).toContain('/public/css/weather-map.css');
        // Without the run index it asks for the newest run by name, never for the directory's whole listing.
        expect(script).not.toMatch(/\/api\/filelist\/forecasts/);
        expect(script).toMatch(/fetch\(`\/api\/latest\/forecasts\?prefix=\$\{prefix\}`\)/);
    });

    test('RRFS is offered beside HRRR in the Forecasters picker only, by name, and never asked for elsewhere', () => {
        // Asked for once, from the Forecasters view, and by the newest name first: no 404 on a box without RRFS.
        expect(script).toMatch(/if \(event\.detail\?\.view === 'forecasters'\) addRrfsRuns\(\);/);
        expect(script).toMatch(/if \(viewNow\(\) === 'forecasters'\) addRrfsRuns\(\);/);
        expect(script.match(/addRrfsRuns\(\)/g)).toHaveLength(3);
        const rrfs = script.slice(script.indexOf('async function addRrfsRuns'));
        expect(rrfs.indexOf('/api/latest/forecasts')).toBeLessThan(rrfs.indexOf('${API_FORECASTS}/${index}'));
        // Leaving Forecasters goes back to HRRR's newest, the first run in the picker.
        expect(script).toMatch(/event\.detail\?\.view !== 'forecasters' && surfaceState\.selectedRunIndex !== 0/);
        // Each model is named where it is drawn.
        expect(script).toMatch(/\$\{name\} model run from/);
        expect(script).not.toMatch(/'HRRR model forecast\.'|`HRRR model run from/);
    });

    test('a run file that arrives after the reader picked another run is not drawn', () => {
        const select = script.slice(script.indexOf('async function selectSurfaceRun'), script.indexOf('async function fetchSurfacePayload'));
        // The answer is held in a local until it is known to be wanted: nothing of it reaches
        // surfaceState, and nothing is drawn, before the check.
        const wait = select.indexOf('const payload = await fetchSurfacePayload(run.filename);');
        const check = select.indexOf('if (surfaceState.selectedRunIndex !== index) return;');
        const keep = select.indexOf('surfaceState.payload = payload;');
        expect(wait).toBeGreaterThan(-1);
        expect(check).toBeGreaterThan(wait);
        expect(keep).toBeGreaterThan(check);
        expect(select.match(/surfaceState\.payload = /g)).toHaveLength(1);
        expect(select).not.toMatch(/surfaceState\.payload = await/);
        expect(select.indexOf('renderSurfaceForecast()')).toBeGreaterThan(keep);
        // A failed load of a run already left does not blank the run on the map.
        const failed = script.slice(script.indexOf("console.error('Error loading a model run:'"));
        expect(failed.indexOf('if (surfaceState.selectedRunIndex !== index) return;')).toBeGreaterThan(-1);
        expect(failed.indexOf('if (surfaceState.selectedRunIndex !== index) return;')).toBeLessThan(failed.indexOf('surfaceState.payload = null;'));
    });

    test('the map\'s colours come from the theme tokens, not from the script', () => {
        for (const text of [script, layers]) {
            expect(text).not.toMatch(/#[0-9a-fA-F]{6}\b/);
            expect(text).not.toMatch(/style=["'`]/);
        }
        // themeColours.js is the one place a script reads a colour, and it reads a token.
        expect(read('public/js/themeColours.js')).toMatch(/`--scale-\$\{name\}-\$\{step\}`/);
        for (const file of ['themeColours.js', 'themeTokens.js', 'basinProfile.js', 'townChart.js', 'snowLine.js', 'svgKit.js', 'chartStack.js',
            'routeStrip.js', 'weatherViews.js', 'weatherPlaces.js', 'gefsCharts.js', 'gefsPrecip.js', 'whenNear.js']) {
            expect(read(`public/js/${file}`)).not.toMatch(/#[0-9a-fA-F]{6}\b|rgba?\(\s*\d/);
        }
        const tokens = read('public/css/theme/tokens.css');
        for (const ramp of ['cold', 'warm', 'wind', 'rain', 'snow', 'cloud']) {
            for (const step of [1, 2, 3, 4, 5]) expect(tokens).toMatch(new RegExp(`--scale-${ramp}-${step}:`));
        }
        expect(tokens).toMatch(/--scale-freezing:/);
        // Every ramp a layer's scale names has tokens behind it.
        const named = new Set([...layers.matchAll(/ramp: '([a-z]+)'/g)].map((m) => m[1]));
        named.add('wind').add('rain').add('snow').add('cloud');
        for (const ramp of named) {
            expect(tokens).toMatch(ramp === 'freezing' ? /--scale-freezing:/ : new RegExp(`--scale-${ramp}-1:`));
        }
    });

    test('the layer picker is buttons filled from what the run carries; the page source offers none', () => {
        expect(main).toMatch(/<div class="layer-groups" id="weather-layer-groups" role="group" aria-label="Show on the map"><\/div>/);
        expect(main).toMatch(/<div class="layer-variants" id="weather-layer-variants" role="group" hidden><\/div>/);
        expect(main).not.toMatch(/id="weather-variable"/);
        expect(script).toMatch(/layerGroups\(layers\)/);
        expect(script).toMatch(/availableLayers\(payload\)/);
        // A button says whether it is on, for a reader who cannot see its colour.
        expect(script).toMatch(/setAttribute\('aria-pressed', String\(pressed\)\)/);
    });

    test('only the Forecasters view offers an older model run; elsewhere the map shows the newest', () => {
        expect(main).toMatch(/<div class="run-selector" data-views="forecasters" hidden>\s*<label for="forecast-run">/);
        expect(script).toMatch(/event\.detail\?\.view !== 'forecasters' && surfaceState\.selectedRunIndex !== 0/);
    });

    test('time is a slider with a play button, opening on the hour under way', () => {
        expect(main).toMatch(/<input type="range" id="forecast-hour"/);
        expect(main).toMatch(/<button type="button" id="forecast-play" class="map-play" aria-pressed="false">/);
        expect(main).not.toMatch(/id="forecast-time"/);
        // A run's first hours are past when it arrives: the slider starts at the hour under way.
        expect(script).toMatch(/surfaceState\.hourIndex = firstHourFromNow\(surfaceState\.payload\.valid_times, Date\.now\(\)\)/);
        expect(script).toMatch(/surfaceState\.fromHour = surfaceState\.hourIndex/);
        expect(script).toMatch(/hourSlider\.min = String\(Math\.min\(surfaceState\.fromHour, last\)\)/);
        expect(script).toMatch(/hourSlider\.value = String\(surfaceState\.hourIndex\)/);
    });

    test('nothing plays until asked: a click, or ?kiosk=1 for a wall screen', () => {
        // The old kiosk panel is gone; its job is the play button's.
        expect(main).not.toMatch(/kiosk-controls|kiosk-toggle|Kiosk Mode/);
        expect(script).toMatch(/get\('kiosk'\) === '1'/);
        expect(script.match(/\bstartPlaying\(\)/g)).toHaveLength(3); // its definition, the button, the kiosk start
        expect(script).toMatch(/if \(kioskRequested\(\)\) \{\s*surfaceState\.playMs = KIOSK_PLAY_MS;\s*startPlaying\(\);/);
        // A wall screen opens on the view that has the map (weatherViews.js).
        expect(read('public/js/weatherViews.js')).toMatch(/params\.get\('kiosk'\) === '1' \? 'industry' : DEFAULT_VIEW/);
    });

    test('the drawn views are fed by the two answers the page already fetches', () => {
        const towns = read('public/js/townForecast.js');
        const hazards = read('public/js/weatherHazards.js');
        // The picker, the chart and the side view take the run the town forecast loaded; the
        // snow level takes the precipitation answer the hazards pane loaded. None fetches again.
        expect(towns).toMatch(/showProfile\(latest\)/);
        expect(towns).toMatch(/showTownChart\(/);
        expect(towns).toMatch(/showRouteStrip\(latest, chosenId, choose\)/);
        expect(hazards).toMatch(/showSnowLevel\(precip\)/);
        for (const file of ['basinProfile.js', 'snowLine.js', 'townChart.js', 'routeStrip.js', 'chartStack.js', 'weatherViews.js', 'weatherPlaces.js']) {
            expect(read(`public/js/${file}`)).not.toMatch(/\bfetch\(/);
        }
        // The readings are one more small question, asked after the forecast is drawn.
        expect(towns.match(/fetch\('\/api\/weather-forecast\/(towns|observed)'/g)).toEqual([
            "fetch('/api/weather-forecast/towns'", "fetch('/api/weather-forecast/observed'",
        ]);
        expect(towns.indexOf('drawPlaces();')).toBeLessThan(towns.indexOf('loadObserved();'));
    });

    test('one place picker: a strip of dots, not a dropdown, and it drives the chart and the side view', () => {
        expect(main).not.toMatch(/id="town-select"|<select[^>]*town/);
        expect(main).toMatch(/<div class="route-strip-chart" id="route-strip-chart"><\/div>/);
        expect(main).toMatch(/<output class="route-strip-name" id="route-strip-name"><\/output>/);
        expect(main).toMatch(/<button type="button" class="strip-step" id="route-strip-west" disabled>West<\/button>/);
        expect(main).toMatch(/<button type="button" class="strip-step" id="route-strip-east" disabled>East<\/button>/);
        // Towns off the highway: a row that is hidden, and empty, until a run carries one.
        expect(main).toMatch(/<div class="route-strip-off" id="route-strip-off" hidden>/);
        expect(main).toMatch(/<div class="route-strip-off-list" id="route-strip-off-list" role="group" aria-labelledby="route-strip-off-label"><\/div>/);
        // No place is named in the page source: the names come with the run.
        expect(main).not.toMatch(/Vernal|Jensen|Roosevelt|Duchesne/);
        const towns = read('public/js/townForecast.js');
        expect(towns).toMatch(/setProfileHighlight\(chosenId\)/);
        expect(towns).toMatch(/drawTown\(chosenId\)/);
        // The only dropdown left on the page is the map's model-run picker, on Forecasters.
        expect([...main.matchAll(/<select id="([^"]+)"/g)].map((m) => m[1])).toEqual(['forecast-run']);
    });

    test('the numbers behind the chart are one closed disclosure, not a table on the page', () => {
        expect(main).toMatch(/<details class="hazard-more chart-table" id="town-numbers" hidden>\s*<summary>Show the numbers<\/summary>/);
        expect(main).not.toMatch(/<details[^>]*id="town-numbers"[^>]*\bopen\b/);
        const numbers = main.slice(main.indexOf('id="town-numbers"'), main.indexOf('</details>', main.indexOf('id="town-numbers"')));
        expect(numbers).toContain('id="town-table"');
        expect(numbers).toContain('id="town-chart-table"');
        // Every table of the town section is inside it.
        const town = main.slice(main.indexOf('id="town-forecast"'), main.indexOf('id="weather-llm"'));
        expect(town.match(/<table\b/g)).toHaveLength(2);
        expect(town.indexOf('<table')).toBeGreaterThan(town.indexOf('id="town-numbers"'));
    });

    test('the snow level is a chart of height against time; its table is one closed disclosure', () => {
        expect(main).toMatch(/<h2 id="snow-level-title">Snow level, hour by hour<\/h2>/);
        expect(main).not.toMatch(/Where rain turns to snow<\/h2>|snow-hillside/);
        expect(main).toMatch(/<details class="hazard-more chart-table" id="snow-level-numbers" hidden>\s*<summary>Show every forecast point<\/summary>/);
        expect(main).not.toMatch(/<details[^>]*id="snow-level-numbers"[^>]*\bopen\b/);
        const numbers = main.slice(main.indexOf('id="snow-level-numbers"'), main.indexOf('</details>', main.indexOf('id="snow-level-numbers"')));
        expect(numbers).toContain('id="hillside-wrap"');
        // The legend names the three kinds and the band, in words beside each colour.
        const legend = main.slice(main.indexOf('id="snow-level-legend"'), main.indexOf('</ul>', main.indexOf('id="snow-level-legend"')));
        expect([...legend.matchAll(/<\/span>([^<]+)<\/li>/g)].map((m) => m[1])).toEqual(['Snow', 'Rain', 'Mix', 'Where rain turns to snow']);
        // The grey bars that drew a hillside down the table's left edge are gone.
        expect(read('public/css/weather-charts.css')).not.toMatch(/hillside-step|--slope/);
    });

    test('the page does not speak of inversions: /about explains them', () => {
        for (const file of ['views/forecast_weather.html', 'public/js/basinProfile.js', 'public/js/townChart.js', 'public/js/townForecast.js',
            'public/js/routeStrip.js', 'public/js/forecast_weather.js', 'public/js/weatherHazards.js', 'public/js/snowLine.js']) {
            expect(read(file)).not.toMatch(/inversion|cold pool/i);
        }
        const about = read('views/about.html');
        expect(about).toMatch(/<h3 id="about-inversion">What is an inversion\?<\/h3>/);
        expect(about.replace(/\s+/g, ' ')).toContain('A temperature inversion (or cold pool) is when warm air lies over cold, dense air that has '
            + 'pooled in the Basin. This means temperatures can be higher on mountain sites than on the Basin floor. This is not common, which is '
            + 'why it is "inverted", hence inversion.');
    });

    test('draws its own charts: no chart library is loaded', () => {
        expect(html).not.toMatch(/plotly/i);
        for (const file of ['townChart.js', 'chartStack.js', 'routeStrip.js', 'basinProfile.js', 'snowLine.js', 'gefsCharts.js']) {
            expect(read(`public/js/${file}`)).not.toMatch(/Plotly/);
        }
    });

    test('the drawn views start empty: no chart, no dot and no snow line in the page source', () => {
        expect(main).toMatch(/<div class="town-chart" id="town-chart"><\/div>/);
        expect(main).toMatch(/<div class="profile-chart" id="profile-chart"><\/div>/);
        expect(main).toMatch(/<div class="snow-level-chart" id="snow-level-chart"><\/div>/);
        expect(main).toMatch(/<div class="precip-hours-wrap hillside-wrap" id="hillside-wrap"><\/div>/);
        expect(main).toMatch(/<ul class="chart-legend" id="town-chart-legend" hidden>/);
        expect(main).toMatch(/<div class="chart-table-past" id="town-chart-table" hidden>/);
        expect(main).not.toMatch(/<svg|<circle|<polyline/);
        // The side view says what its ground is: a sketch from the forecast points.
        expect(main).toMatch(/The ground is a sketch/);
    });

    test('the hazards pane and the town table start empty, never with a made-up value', () => {
        expect(main).toMatch(/id="hazard-alerts" data-state="loading"/);
        expect(main).toMatch(/<table class="town-table" id="town-table" hidden>/);
        expect(main).toMatch(/<div class="precip-hours-wrap" id="precip-hours-wrap" hidden>/);
        expect(main).not.toMatch(/No (active )?alerts|--°F|\d+°F/);
    });

    test('loads its scripts and its pane styles', () => {
        for (const file of ['/public/js/weatherViews.js', '/public/js/weatherHazards.js', '/public/js/townForecast.js', '/public/js/forecast_weather.js',
            '/public/js/gefsCharts.js',
            '/public/css/weather-views.css', '/public/css/weather-panes.css', '/public/css/weather-map.css', '/public/css/weather-charts.css']) {
            expect(html).toContain(file);
        }
    });

    test('carries one icon, and it does something: play', () => {
        const icons = [...main.matchAll(/<i class="([^"]*)"/g)].map((m) => m[1]);
        expect(icons).toEqual(['fas fa-play']);
    });

    test('its tables scroll inside their own box, so the page does not scroll sideways (#101)', () => {
        const css = read('public/css/weather-panes.css');
        const rule = css.match(/\.precip-hours-wrap,\s*\.town-table-wrap\s*\{([^}]*)\}/)[1];
        expect(rule).toMatch(/overflow-x:\s*auto/);
        // The screen-reader labels in the cells are absolutely placed. Unless their scrolling box
        // is their containing block they escape it and widen the page by the table's hidden part.
        expect(rule).toMatch(/position:\s*relative/);
    });

});
