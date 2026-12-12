// All page copy in one place. Keep it short and plain.

export const DISCLAIMER = 'This is a student research project, not a medical device. Results can be wrong. See a doctor for any health concern.';

export const AREAS = {
  head:    { name: 'Head',    modules: ['brain'] },
  eyes:    { name: 'Eyes',    modules: ['eye'] },
  scalp:   { name: 'Scalp',   modules: ['hair'] },
  chest:   { name: 'Chest',   modules: ['heart', 'xray'] },
  skin:    { name: 'Skin',    modules: ['skin'] },
  general: { name: 'Whole body', modules: ['diabetes'] }
};

export const MODULES = {
  skin: {
    name: 'Skin', icon: 'skin', area: 'skin',
    line: 'Check a mole or skin spot against seven lesion types, including melanoma.',
    hint: 'A close, sharp photo of one spot. Dermatoscope images work best.',
    conditions: {
      'Actinic keratosis': 'Rough, scaly patch from sun damage. Can turn cancerous.',
      'Basal cell carcinoma': 'The most common skin cancer. Grows slowly.',
      'Benign keratosis': 'Harmless growths such as sun spots.',
      'Dermatofibroma': 'A small, firm, harmless bump.',
      'Melanocytic nevus (mole)': 'An ordinary mole.',
      'Melanoma': 'Cancer of pigment cells. Very treatable when caught early.',
      'Vascular lesion': 'Growths of blood vessels. Usually harmless.'
    },
    limits: [
      'Trained on dermatoscope images; phone photos are less reliable.',
      'Any spot that changes, bleeds or itches needs a doctor, whatever the result.'
    ]
  },
  brain: {
    name: 'Brain', icon: 'brain', area: 'head',
    line: 'Read one MRI slice for glioma, meningioma or a pituitary tumour.',
    hint: 'One brain MRI slice saved as JPG or PNG.',
    conditions: {
      glioma: 'A tumour of the brain’s supporting cells.',
      meningioma: 'A tumour of the brain’s outer membranes. Usually benign.',
      notumor: 'No tumour visible in this slice.',
      pituitary: 'A tumour of the pituitary gland. Usually benign.'
    },
    limits: [
      'It sees one slice, so a tumour outside that slice can be missed.',
      'It does not know other conditions such as stroke.'
    ]
  },
  eye: {
    name: 'Eye', icon: 'eye', area: 'eyes',
    line: 'Screen a retinal photo for cataract, glaucoma and diabetic retinopathy.',
    hint: 'A retinal fundus photo from an eye clinic, not a phone photo of the eye.',
    conditions: {
      cataract: 'Clouding of the lens that blurs vision.',
      diabetic_retinopathy: 'Retina damage caused by diabetes.',
      glaucoma: 'Damage to the optic nerve, often silent.',
      normal: 'No signs of the three conditions.'
    },
    limits: [
      'Needs fundus camera images.',
      'Any change in your vision should be checked by an eye doctor.'
    ]
  },
  hair: {
    name: 'Hair & scalp', icon: 'scalp', area: 'scalp',
    line: 'Match a scalp photo against ten common hair and scalp conditions.',
    hint: 'A close photo of the affected scalp area.',
    conditions: {
      'Alopecia Areata': 'Round, smooth patches of hair loss.',
      'Contact Dermatitis': 'Itchy rash from something the scalp touched.',
      'Folliculitis': 'Inflamed hair follicles.',
      'Head Lice': 'Tiny insects on the scalp.',
      'Lichen Planus': 'Inflammation that can scar.',
      'Male Pattern Baldness': 'Inherited thinning at temples and crown.',
      'Psoriasis': 'Thick, red, scaly patches.',
      'Seborrheic Dermatitis': 'Greasy, flaky scaling.',
      'Telogen Effluvium': 'Temporary shedding after stress or illness.',
      'Tinea Capitis': 'A fungal scalp infection.'
    },
    limits: [
      'Its test score is likely too high: the dataset has near-duplicate photos.',
      'Sudden or patchy hair loss should be seen by a dermatologist.'
    ]
  },
  diabetes: {
    name: 'Diabetes', icon: 'drop', area: 'general',
    line: 'Estimate diabetes risk from eight routine check-up readings.',
    hint: 'Use numbers from a recent check-up.',
    conditions: { Diabetes: 'Raised risk of type 2 diabetes.', 'No diabetes': 'Readings look typical.' },
    limits: [
      'Trained only on adult women of Pima heritage.',
      'A blood test such as HbA1c is needed to diagnose diabetes.'
    ],
    fields: {
      Pregnancies: ['Pregnancies', 'times'], Glucose: ['Glucose', 'mg/dL'], BloodPressure: ['Blood pressure (lower)', 'mmHg'],
      SkinThickness: ['Skin fold', 'mm'], Insulin: ['Insulin', 'µU/mL'], BMI: ['BMI', 'kg/m²'],
      DiabetesPedigreeFunction: ['Family history score', ''], Age: ['Age', 'years']
    },
    key: ['Glucose', 'BMI', 'Age', 'BloodPressure', 'Insulin'],
    samples: {
      'Lower-risk example': { Pregnancies: 1, Glucose: 95, BloodPressure: 70, SkinThickness: 20, Insulin: 80, BMI: 23.1, DiabetesPedigreeFunction: 0.25, Age: 28 },
      'Higher-risk example': { Pregnancies: 6, Glucose: 172, BloodPressure: 84, SkinThickness: 35, Insulin: 160, BMI: 36.4, DiabetesPedigreeFunction: 0.9, Age: 52 }
    }
  },
  heart: {
    name: 'Heart', icon: 'heart', area: 'chest',
    line: 'Estimate heart disease risk from eleven cardiac check-up readings.',
    hint: 'Use numbers from a recent cardiac check-up.',
    conditions: { 'Heart disease': 'Raised risk of heart disease.', 'No heart disease': 'Readings look typical.' },
    limits: [
      'It cannot replace an ECG review or a cardiologist.',
      'Chest pain right now is an emergency. Call for help.'
    ],
    fields: {
      Age: ['Age', 'years'], Sex: ['Sex', ''], ChestPainType: ['Chest pain type', ''], RestingBP: ['Resting blood pressure', 'mmHg'],
      Cholesterol: ['Cholesterol', 'mg/dL'], FastingBS: ['Fasting blood sugar over 120', ''], RestingECG: ['Resting ECG', ''],
      MaxHR: ['Max heart rate', 'bpm'], ExerciseAngina: ['Chest pain on exercise', ''], Oldpeak: ['ST depression', 'mm'],
      ST_Slope: ['ST slope', '']
    },
    options: {
      Sex: { M: 'Male', F: 'Female' },
      ChestPainType: { ASY: 'None', ATA: 'Atypical', NAP: 'Non-anginal', TA: 'Typical' },
      RestingECG: { Normal: 'Normal', ST: 'ST-T change', LVH: 'LVH' },
      ExerciseAngina: { N: 'No', Y: 'Yes' },
      ST_Slope: { Up: 'Up', Flat: 'Flat', Down: 'Down' },
      FastingBS: { 0: 'No', 1: 'Yes' }
    },
    key: ['Cholesterol', 'RestingBP', 'MaxHR', 'Oldpeak', 'Age'],
    samples: {
      'Lower-risk example': { Age: 38, Sex: 'F', ChestPainType: 'ATA', RestingBP: 118, Cholesterol: 190, FastingBS: 0, RestingECG: 'Normal', MaxHR: 172, ExerciseAngina: 'N', Oldpeak: 0, ST_Slope: 'Up' },
      'Higher-risk example': { Age: 63, Sex: 'M', ChestPainType: 'ASY', RestingBP: 150, Cholesterol: 280, FastingBS: 1, RestingECG: 'ST', MaxHR: 108, ExerciseAngina: 'Y', Oldpeak: 2, ST_Slope: 'Flat' }
    }
  },
  xray: {
    name: 'Chest X-ray', icon: 'lungs', area: 'chest',
    line: 'Check a chest X-ray for signs of pneumonia.',
    hint: 'A front-view chest X-ray image.',
    conditions: { Pneumonia: 'Signs of lung infection.', Normal: 'No signs of pneumonia.' },
    limits: ['A radiologist must read any X-ray used for care.']
  }
};

const PRETTY = { notumor: 'No tumour', glioma: 'Glioma', meningioma: 'Meningioma', pituitary: 'Pituitary tumour',
  cataract: 'Cataract', diabetic_retinopathy: 'Diabetic retinopathy', glaucoma: 'Glaucoma', normal: 'Normal' };
export const pretty = (label) => PRETTY[label] || label;

export function level(p) {
  if (p == null) return null;
  if (p > 0.6) return { id: 'high', name: 'High' };
  if (p >= 0.3) return { id: 'mod', name: 'Moderate' };
  return { id: 'low', name: 'Low' };
}
