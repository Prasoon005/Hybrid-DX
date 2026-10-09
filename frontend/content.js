/* Page copy and narration for every module. Edit text here; both the landing
   page and the detector read it. Keep to plain ASCII where possible: the
   self-hosted fonts only cover ASCII and curly single quotes. */
window.HDX_CONTENT = (function(){
  "use strict";

  var IMAGE_STEPS = [
    ['Upload', 'Your image goes to this server only. Nothing is stored.'],
    ['Prepare', 'Resized to 224 x 224 pixels and colour-normalised.'],
    ['Analyse', 'EfficientNet-B0, fine-tuned on medical images, extracts visual features.'],
    ['Score', 'Every class gets a probability. Together they add up to 100%.'],
    ['Rank', 'The top class is the result, shown with its confidence.']
  ];
  var IMAGE_TRAINING = 'Trained on 80% of the images, tuned on 10% and tested on the last 10%, which it never saw. The accuracy shown comes from that test set.';

  var TABULAR_STEPS = [
    ['Enter', 'Type in readings from a routine check-up.'],
    ['Prepare', 'Values are scaled and categories encoded, as in training.'],
    ['Select', 'Three algorithms were compared in training. The best was kept.'],
    ['Estimate', 'The model returns the probability of each outcome.'],
    ['Report', 'The likely outcome is shown next to the model\'s tested accuracy.']
  ];
  var TABULAR_TRAINING = 'Trained on 80% of the records and tested once on the 20% it never saw.';

  return {
    landing: {
      vision: 'Hybrid D X. Six medical A I models in one place. Hover over a chapter to learn more.',
      expression: 'skin', craftsmanship: 'brain', refinement: 'eye', balance: 'hair', origin: 'vitals'
    },
    vitals: 'Vitals. Two risk models that use check-up numbers instead of images: diabetes and heart disease.',

    modules: {
      skin: {
        tagline: 'Spot the difference between a harmless mole and a lesion worth a second look.',
        short: 'Skin. Matches a lesion photo to seven types, from harmless moles to melanoma.',
        narration: 'Skin scan. Upload a close photo of one skin lesion to match it against seven types, including melanoma.',
        steps: IMAGE_STEPS, training: IMAGE_TRAINING,
        dataset: 'HAM10000: 10,015 dermatoscope images of pigmented skin lesions, collected over 20 years at clinics in Austria and Australia.',
        classes: {
          'Actinic keratosis': 'A rough, scaly patch caused by years of sun damage. It can turn into skin cancer, so doctors often treat it.',
          'Basal cell carcinoma': 'The most common skin cancer. It grows slowly and rarely spreads, but should be removed.',
          'Benign keratosis': 'Harmless growths such as seborrhoeic keratoses and sun spots. Common with age.',
          'Dermatofibroma': 'A small, firm, harmless bump, often on the legs.',
          'Melanocytic nevus (mole)': 'An ordinary mole. By far the most common class in the dataset.',
          'Melanoma': 'Cancer of the pigment cells. The most dangerous common skin cancer, and very treatable when caught early.',
          'Vascular lesion': 'Growths made of blood vessels, such as cherry angiomas. Usually harmless.'
        },
        facts: [
          ['ABCDE', 'Dermatologists check moles for Asymmetry, irregular Borders, uneven Colour, Diameter over 6 mm and Evolving size or shape.'],
          ['Early matters', 'Melanoma found while it is still thin is usually curable with a simple operation.'],
          ['Two in three', 'About two thirds of the HAM10000 images are ordinary moles, which is why the model was trained with extra weight on the rarer classes.']
        ],
        limits: [
          'The model was trained on dermatoscope images. Ordinary phone photos look different and give less reliable results.',
          'Some lesions appear several times in HAM10000, so the test accuracy is slightly optimistic.',
          'It always picks one of its seven classes, even for a photo that is not a skin lesion.',
          'Any lesion that is changing, bleeding or itching needs a doctor, whatever the result.'
        ]
      },

      brain: {
        tagline: 'Read a single MRI slice and tell four kinds of scan apart.',
        short: 'Brain. Reads one M R I slice and checks for three tumour types.',
        narration: 'Brain M R I scan. Upload one slice to check for glioma, meningioma, a pituitary tumour, or no tumour.',
        steps: IMAGE_STEPS, training: IMAGE_TRAINING,
        dataset: 'Brain Tumor MRI Dataset (Masoud Nickparvar): a public collection that merges the Figshare, SARTAJ and Br35H MRI sets into four classes.',
        classes: {
          glioma: 'A tumour that grows from the glial cells that support nerve cells. Gliomas range from slow-growing to aggressive.',
          meningioma: 'A tumour of the meninges, the membranes around the brain. Most are benign and slow-growing.',
          notumor: 'No tumour visible in this slice.',
          pituitary: 'A tumour of the pituitary gland at the base of the brain. Most are benign adenomas that can affect hormones.'
        },
        facts: [
          ['Benign is common', 'Meningiomas are the most common primary brain tumour, and most of them are not cancerous.'],
          ['MRI is standard', 'MRI is the main imaging test for brain tumours because it shows soft tissue in fine detail.'],
          ['One slice only', 'A full scan has dozens of slices. This model looks at one, so it sees only part of the picture.']
        ],
        limits: [
          'A tumour can be missed if it is not visible in the slice you upload.',
          'The model has not seen other brain conditions such as stroke or multiple sclerosis, and will still pick one of its four classes.',
          'A real diagnosis needs a radiologist, the full scan and often a biopsy.'
        ]
      },

      eye: {
        tagline: 'Screen a retinal photo for three of the most common causes of vision loss.',
        short: 'Eye. Screens retinal photos for cataract, glaucoma and diabetic retinopathy.',
        narration: 'Eye scan. Upload a retinal photo to check for cataract, glaucoma or diabetic retinopathy.',
        steps: IMAGE_STEPS, training: IMAGE_TRAINING,
        dataset: 'Eye Diseases Classification (Guna Venkat Doddi): about 4,200 retinal fundus images in four roughly balanced classes.',
        classes: {
          cataract: 'Clouding of the eye\'s lens that blurs vision. Treated with a routine operation.',
          diabetic_retinopathy: 'Damage to the blood vessels of the retina caused by diabetes. Regular screening prevents most sight loss.',
          glaucoma: 'Damage to the optic nerve, often linked to raised eye pressure. Usually painless and unnoticed until sight is lost.',
          normal: 'No signs of the three conditions above.'
        },
        facts: [
          ['Leading cause', 'Cataract is the leading cause of blindness worldwide, and surgery can usually restore sight.'],
          ['Silent thief', 'Glaucoma usually has no symptoms early on, which is why eye-pressure and optic-nerve checks matter.'],
          ['Diabetes and eyes', 'People with diabetes are advised to have a retinal screening at least once a year.']
        ],
        limits: [
          'It needs fundus camera images. A phone photo of the front of the eye will give meaningless results.',
          'It knows only these four classes and will not detect other eye conditions.',
          'Changes in your vision should always be checked by an eye doctor.'
        ]
      },

      hair: {
        tagline: 'Match a scalp photo against ten common hair and scalp conditions.',
        short: 'Hair. Matches a scalp photo against ten common conditions.',
        narration: 'Hair and scalp scan. Upload a close scalp photo to match it against ten common conditions.',
        steps: IMAGE_STEPS, training: IMAGE_TRAINING,
        dataset: 'Hair Diseases (Sundar Annamalai): scalp images across ten conditions. This model used the 9,600 images in its train folder and made its own split from them.',
        classes: {
          'Alopecia Areata': 'An autoimmune condition that causes round, smooth patches of hair loss.',
          'Contact Dermatitis': 'An itchy rash caused by something the scalp touched, such as hair dye.',
          'Folliculitis': 'Inflamed hair follicles, often from bacteria, that look like small red bumps.',
          'Head Lice': 'Tiny insects living on the scalp. They cause itching and spread by head-to-head contact.',
          'Lichen Planus': 'An inflammatory condition. On the scalp it can cause scarring hair loss.',
          'Male Pattern Baldness': 'Inherited thinning at the temples and crown. Also called androgenetic alopecia.',
          'Psoriasis': 'An immune condition causing thick, red, scaly patches.',
          'Seborrheic Dermatitis': 'Greasy, flaky scaling. Dandruff is its mildest form.',
          'Telogen Effluvium': 'Temporary, even shedding a few months after stress, illness or childbirth.',
          'Tinea Capitis': 'A fungal scalp infection, most common in children. Needs antifungal medicine.'
        },
        facts: [
          ['Usually temporary', 'Telogen effluvium normally settles on its own within about six months.'],
          ['Not all loss is genetic', 'Infections, autoimmune conditions and stress can all cause hair loss, and many are treatable.'],
          ['Look-alikes', 'Psoriasis and seborrheic dermatitis can look very similar, even to doctors.']
        ],
        limits: [
          'Its 100 percent test score is almost certainly too good to be true. The dataset seems to contain near-copies of the same photos, so test images resemble training images.',
          'Real-world photos with different lighting and cameras will be harder than the test set.',
          'Sudden or patchy hair loss should be seen by a dermatologist.'
        ]
      },

      diabetes: {
        tagline: 'Estimate diabetes risk from eight routine check-up readings.',
        short: 'Diabetes. Estimates risk from eight check-up readings.',
        narration: 'Diabetes risk. Enter eight check-up readings, such as glucose and B M I, to get an estimated risk.',
        steps: TABULAR_STEPS, training: TABULAR_TRAINING,
        dataset: 'Pima Indians Diabetes Database: 768 records of women aged 21 and over, from the US National Institute of Diabetes and Digestive and Kidney Diseases.',
        samples: {
          'Lower-risk sample': { Pregnancies: 1, Glucose: 95, BloodPressure: 70, SkinThickness: 20, Insulin: 80, BMI: 23.1, DiabetesPedigreeFunction: 0.25, Age: 28 },
          'Higher-risk sample': { Pregnancies: 6, Glucose: 172, BloodPressure: 84, SkinThickness: 35, Insulin: 160, BMI: 36.4, DiabetesPedigreeFunction: 0.9, Age: 52 }
        },
        fields: {
          Pregnancies: 'Number of times pregnant.',
          Glucose: 'Blood glucose two hours into an oral glucose tolerance test.',
          BloodPressure: 'Diastolic blood pressure, the lower number.',
          SkinThickness: 'Skinfold thickness at the back of the upper arm.',
          Insulin: 'Blood insulin two hours after the glucose drink.',
          BMI: 'Body mass index: weight in kg divided by height in metres squared.',
          DiabetesPedigreeFunction: 'A score for diabetes in the family history. Higher means more relatives affected.',
          Age: 'Age in years.'
        },
        facts: [
          ['Glucose leads', 'Blood glucose is the strongest single signal in this dataset.'],
          ['Often silent', 'Type 2 diabetes can go unnoticed for years, which is why routine glucose tests matter.'],
          ['Modifiable', 'Weight, activity and diet strongly affect type 2 diabetes risk.']
        ],
        limits: [
          'Every record is from an adult woman of Pima heritage, so results for men or other groups are less reliable.',
          'The dataset records some missing values as zero (for example insulin), which limits accuracy.',
          'A blood test such as HbA1c or fasting glucose is needed to diagnose diabetes.'
        ]
      },

      heart: {
        tagline: 'Estimate heart disease risk from eleven cardiac check-up readings.',
        short: 'Heart. Estimates risk from eleven cardiac readings.',
        narration: 'Heart risk. Enter eleven cardiac readings, such as blood pressure and cholesterol, to get an estimated risk.',
        steps: TABULAR_STEPS, training: TABULAR_TRAINING,
        dataset: 'Heart Failure Prediction Dataset (fedesoriano): 918 patients combined from five hospital datasets, including Cleveland and Hungary.',
        samples: {
          'Lower-risk sample': { Age: 38, Sex: 'F', ChestPainType: 'ATA', RestingBP: 118, Cholesterol: 190, FastingBS: 0, RestingECG: 'Normal', MaxHR: 172, ExerciseAngina: 'N', Oldpeak: 0, ST_Slope: 'Up' },
          'Higher-risk sample': { Age: 63, Sex: 'M', ChestPainType: 'ASY', RestingBP: 150, Cholesterol: 280, FastingBS: 1, RestingECG: 'ST', MaxHR: 108, ExerciseAngina: 'Y', Oldpeak: 2, ST_Slope: 'Flat' }
        },
        fields: {
          Age: 'Age in years.',
          Sex: 'M for male, F for female.',
          ChestPainType: 'TA typical angina, ATA atypical angina, NAP non-anginal pain, ASY no symptoms.',
          RestingBP: 'Blood pressure at rest, the upper number.',
          Cholesterol: 'Total serum cholesterol.',
          FastingBS: '1 if fasting blood sugar is above 120 mg/dL, otherwise 0.',
          RestingECG: 'Normal, ST (ST-T wave abnormality) or LVH (thickened left ventricle).',
          MaxHR: 'Highest heart rate reached during an exercise test.',
          ExerciseAngina: 'Y if exercise brings on chest pain, otherwise N.',
          Oldpeak: 'How far the ST segment of the ECG drops during exercise.',
          ST_Slope: 'Shape of the ST segment at peak exercise: Up, Flat or Down.'
        },
        facts: [
          ['Leading cause', 'Cardiovascular disease is the leading cause of death worldwide.'],
          ['Exercise tells a lot', 'Several of the strongest signals here come from the exercise test: chest pain, ST slope and ST depression.'],
          ['Many are preventable', 'Blood pressure, cholesterol, smoking and diabetes are all risk factors that can be treated.']
        ],
        limits: [
          'Some records in the dataset have a cholesterol of 0, which really means the value was missing.',
          'It estimates risk from a snapshot of numbers. It cannot replace an ECG review or a cardiologist.',
          'Chest pain right now is an emergency. Call for help instead of using this tool.'
        ]
      }
    },

    /* readable names for raw class labels */
    pretty: function(label){
      var map = { notumor: 'No tumour', glioma: 'Glioma', meningioma: 'Meningioma', pituitary: 'Pituitary tumour',
                  cataract: 'Cataract', diabetic_retinopathy: 'Diabetic retinopathy', glaucoma: 'Glaucoma', normal: 'Normal' };
      return map[label] || label;
    }
  };
})();
