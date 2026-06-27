document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('fitness-form');
    const resultsSection = document.getElementById('results-section');
    const errorMessage = document.getElementById('error-message');
    const resetBtn = document.getElementById('reset-btn');
    const carbsWarning = document.getElementById('carbs-warning');

    // Unit toggle
    const btnMetric = document.getElementById('btn-metric');
    const btnImperial = document.getElementById('btn-imperial');
    const heightGroupMetric = document.getElementById('height-group-metric');
    const heightGroupImperial = document.getElementById('height-group-imperial');
    const weightLabel = document.getElementById('weight-label');
    const weightInput = document.getElementById('weight');

    let currentUnit = 'metric'; // 'metric' | 'imperial'

    // Result elements
    const bmiValue = document.getElementById('bmi-value');
    const bmiCategory = document.getElementById('bmi-category');
    const bmrValue = document.getElementById('bmr-value');
    const tdeeValue = document.getElementById('tdee-value');
    const goalCaloriesValue = document.getElementById('goal-calories-value');
    const goalLabel = document.getElementById('goal-label');
    const proteinValue = document.getElementById('protein-value');
    const fatValue = document.getElementById('fat-value');
    const carbsValue = document.getElementById('carbs-value');

    // ─── Unit Toggle ────────────────────────────────────────────────────────────
    function switchUnit(unit) {
        currentUnit = unit;

        if (unit === 'metric') {
            btnMetric.classList.add('active');
            btnImperial.classList.remove('active');
            heightGroupMetric.classList.remove('hidden');
            heightGroupImperial.classList.add('hidden');
            weightLabel.textContent = 'Weight (kg)';
            weightInput.placeholder = 'e.g. 70';
            weightInput.min = 30;
            weightInput.max = 300;
        } else {
            btnImperial.classList.add('active');
            btnMetric.classList.remove('active');
            heightGroupMetric.classList.add('hidden');
            heightGroupImperial.classList.remove('hidden');
            weightLabel.textContent = 'Weight (lbs)';
            weightInput.placeholder = 'e.g. 154';
            weightInput.min = 66;
            weightInput.max = 660;
        }

        // Reset results when switching units
        resetResults();
    }

    btnMetric.addEventListener('click', () => switchUnit('metric'));
    btnImperial.addEventListener('click', () => switchUnit('imperial'));

    // ─── Reset ──────────────────────────────────────────────────────────────────
    function resetResults() {
        resultsSection.classList.add('hidden');
        carbsWarning.classList.add('hidden');
        resetBtn.classList.add('hidden');
        errorMessage.classList.add('hidden');
    }

    function resetAll() {
        form.reset();
        resetResults();
    }

    resetBtn.addEventListener('click', resetAll);

    // ─── Form Submit ─────────────────────────────────────────────────────────────
    form.addEventListener('submit', (e) => {
        e.preventDefault();

        // Hide previous errors and results
        errorMessage.classList.add('hidden');
        resultsSection.classList.add('hidden');
        carbsWarning.classList.add('hidden');

        // Remove animation to re-trigger it
        resultsSection.style.animation = 'none';
        resultsSection.offsetHeight; // force reflow
        resultsSection.style.animation = null;

        // Get inputs
        const age = parseInt(document.getElementById('age').value);
        const gender = document.getElementById('gender').value;
        const activityMultiplier = parseFloat(document.getElementById('activity').value);
        const goal = document.getElementById('goal').value;

        // ── Get weight in kg ──
        const weightRaw = parseFloat(weightInput.value);
        let weightKg;
        if (currentUnit === 'imperial') {
            weightKg = weightRaw * 0.453592; // lbs → kg
        } else {
            weightKg = weightRaw;
        }

        // ── Get height in cm ──
        let heightCm;
        if (currentUnit === 'imperial') {
            const ft = parseFloat(document.getElementById('height-ft').value) || 0;
            const inches = parseFloat(document.getElementById('height-in').value) || 0;
            heightCm = (ft * 12 + inches) * 2.54;
        } else {
            heightCm = parseFloat(document.getElementById('height-cm').value);
        }

        // Validation
        if (!age || !gender || !weightRaw || !heightCm || !activityMultiplier || !goal) {
            errorMessage.textContent = 'Please fill out all fields.';
            errorMessage.classList.remove('hidden');
            return;
        }

        if (currentUnit === 'imperial') {
            const ft = parseFloat(document.getElementById('height-ft').value);
            if (!ft) {
                errorMessage.textContent = 'Please enter a valid height.';
                errorMessage.classList.remove('hidden');
                return;
            }
        }

        // ─── 1. BMI Calculation ───────────────────────────────────────────────
        const heightInMeters = heightCm / 100;
        const bmi = weightKg / (heightInMeters * heightInMeters);

        // Fixed: use WHO standard boundaries
        let category = '';
        if (bmi < 18.5) category = 'Underweight';
        else if (bmi < 25.0) category = 'Normal weight';  // Fixed: was 24.9
        else if (bmi < 30.0) category = 'Overweight';     // Fixed: was 29.9
        else category = 'Obese';

        // ─── 2. BMR Calculation (Mifflin-St Jeor) ────────────────────────────
        let bmr = (10 * weightKg) + (6.25 * heightCm) - (5 * age);
        if (gender === 'male') {
            bmr += 5;
        } else {
            bmr -= 161;
        }

        // ─── 3. TDEE ──────────────────────────────────────────────────────────
        const tdee = bmr * activityMultiplier;

        // ─── 4. Goal Calories ─────────────────────────────────────────────────
        let targetCalories = tdee;
        let goalText = '';

        if (goal === 'fat-loss') {
            targetCalories = tdee - 500;
            goalText = 'Fat Loss (-500 kcal)';
        } else if (goal === 'muscle-gain') {
            targetCalories = tdee + 500;
            goalText = 'Muscle Gain (+500 kcal)';
        } else {
            targetCalories = tdee;
            goalText = 'Maintenance';
        }

        // ─── 5. Macros ────────────────────────────────────────────────────────
        // Protein: 2g per kg body weight
        const proteinGrams = weightKg * 2;
        const proteinCalories = proteinGrams * 4;

        // Fat: 25% of total calories
        const fatCalories = targetCalories * 0.25;
        const fatGrams = fatCalories / 9;

        // Carbs: Remaining calories — Fixed: guard against negative carbs
        const carbsCalories = targetCalories - proteinCalories - fatCalories;
        const carbsGrams = Math.max(0, carbsCalories / 4); // Fix: clamp to 0

        // Show carbs warning if they're very low
        if (carbsCalories < 50) {
            carbsWarning.classList.remove('hidden');
        }

        // ─── Update UI ────────────────────────────────────────────────────────
        bmiValue.textContent = bmi.toFixed(1);
        bmiCategory.textContent = category;

        bmrValue.textContent = Math.round(bmr).toLocaleString();
        tdeeValue.textContent = Math.round(tdee).toLocaleString();

        goalCaloriesValue.textContent = Math.round(targetCalories).toLocaleString();
        goalLabel.textContent = goalText;

        proteinValue.textContent = Math.round(proteinGrams);
        fatValue.textContent = Math.round(fatGrams);
        carbsValue.textContent = Math.round(carbsGrams);

        // Show results & reset button
        resultsSection.classList.remove('hidden');
        resetBtn.classList.remove('hidden');

        // Scroll to results on mobile
        if (window.innerWidth <= 640) {
            setTimeout(() => {
                resultsSection.scrollIntoView({ behavior: 'smooth' });
            }, 100);
        }
    });
});
