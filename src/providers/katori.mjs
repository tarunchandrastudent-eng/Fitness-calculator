const SOURCE = 'Katori Indian food nutrition dataset · getkatori.com/data · CC BY 4.0';
const preparationOrder = { home: 0, restaurant: 1, dhaba: 2 };

function parseCsvLine(line) {
    const cells = [];
    let cell = '';
    let quoted = false;
    for (let index = 0; index < line.length; index += 1) {
        const character = line[index];
        if (character === '"') {
            if (quoted && line[index + 1] === '"') { cell += '"'; index += 1; }
            else quoted = !quoted;
        } else if (character === ',' && !quoted) {
            cells.push(cell); cell = '';
        } else cell += character;
    }
    cells.push(cell);
    return cells;
}

function parseCsv(csvText) {
    const [headerLine, ...lines] = csvText.split(/\r?\n/).filter(Boolean);
    const headers = parseCsvLine(headerLine);
    return lines.map((line) => Object.fromEntries(headers.map((header, index) => [header, parseCsvLine(line)[index] || ''])));
}

const normalizeFoodName = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function loadKatori(csvText) {
    const rows = parseCsv(csvText);

    function search(query, limit = 3) {
        const normalizedQuery = normalizeFoodName(query);
        if (!normalizedQuery) return [];
        const matches = rows.filter((food) => {
            const name = normalizeFoodName(food.dish);
            return name && (normalizedQuery === name || normalizedQuery.includes(name));
        });
        // Longest dish name wins so "masala dosa" beats a bare "dosa" row.
        const longestMatch = Math.max(0, ...matches.map((food) => normalizeFoodName(food.dish).length));
        return matches.filter((food) => normalizeFoodName(food.dish).length === longestMatch)
            .sort((a, b) => preparationOrder[a.preparation] - preparationOrder[b.preparation])
            .slice(0, limit)
            .map((food) => ({
                id: `katori-${food.slug}-${food.preparation}`,
                label: `${food.dish} · ${food.preparation} · ${food.serving}`,
                source: SOURCE,
                nutrients: {
                    calories: Number(food.kcal_per_100g),
                    protein: Number(food.protein_g_per_100g),
                    carbs: Number(food.carbs_g_per_100g),
                    fat: Number(food.fat_g_per_100g),
                    fiber: null, saturatedFat: null, sodium: null, potassium: null, calcium: null,
                    iron: null, vitaminC: null, vitaminA: null, vitaminB12: null, folate: null
                }
            }));
    }

    return { search, count: rows.length };
}
