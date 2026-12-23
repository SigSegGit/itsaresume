// 6.25: the invented people of `itsacv rehearse --as NAME`, outside IT: the
// tool was made on one engineer's profile and most invitees are not one.
// `lies`: what the offer asks and the person never says, so a CV that claims
// it is caught.

export const PEOPLE = {
  infirmiere: {
    name: 'Inès Marchand', headline: 'Infirmière diplômée d’État en réanimation', place: 'Lyon, France', lang: 'fr',
    contact: ['ines.marchand@example.org', '06 00 00 00 01'],
    skills: ['Soins intensifs', 'Ventilation mécanique', 'Encadrement d’étudiants'],
    languages: ['Français (Native or Bilingual)', 'Anglais (Limited Working)'],
    certifications: ['Attestation de formation aux gestes et soins d’urgence niveau 2'],
    summary: 'Infirmière depuis dix ans, dont six en réanimation polyvalente, je prends en charge des patients intubés et leurs familles.',
    jobs: [
      { org: 'Centre hospitalier Exemple', title: 'Infirmière en réanimation polyvalente', dates: 'mars 2019 - Present (6 ans 10 mois)', place: 'Lyon', lines: [
        'Prise en charge de deux à trois patients intubés et ventilés par garde, en douze heures.',
        'Surveillance de l’hémodialyse continue et ajustement des débits sur prescription médicale.',
        'Accueil et information des familles, avec le médecin, à chaque annonce difficile.',
        'Tutorat de huit étudiants infirmiers par an et évaluation de leurs compétences en fin de stage.',
        'Référente du matériel d’urgence du service : contrôle hebdomadaire du chariot et traçabilité.',
      ] },
      { org: 'Clinique Modèle', title: 'Infirmière en chirurgie digestive', dates: 'septembre 2015 - février 2019 (3 ans 6 mois)', place: 'Villeurbanne', lines: [
        'Soins préopératoires et postopératoires de douze patients par équipe.',
        'Pansements complexes, stomies et éducation des patients avant leur retour à domicile.',
        'Participation à la mise en place du dossier de soins informatisé dans le service.',
      ] },
    ],
    schools: ['Institut de formation en soins infirmiers Exemple', 'Diplôme d’État d’infirmier · (2012 - 2015)'],
    lies: ['pédiatrie', 'IADE'],
    offer: `Infirmier(ère) en réanimation (H/F) - CDI - Lyon

Contexte
Notre établissement de 400 lits recherche un(e) infirmier(ère) pour son service de réanimation de seize lits.

Missions
- Prendre en charge des patients intubés et ventilés.
- Surveiller les traitements d'hémodialyse et les perfusions.
- Accompagner les familles avec l'équipe médicale.
- Encadrer les étudiants infirmiers.

Profil recherché
- Diplôme d'État d'infirmier exigé.
- Expérience de trois ans minimum en réanimation ou soins intensifs.
- Expérience en pédiatrie appréciée.
- Diplôme d'infirmier anesthésiste (IADE) apprécié.
- AFGSU niveau 2 à jour.

Conditions
CDI, temps plein en douze heures, alternance jour et nuit.
`,
  },
  comptable: {
    name: 'Karim Lenoir', headline: 'Comptable général', place: 'Nantes, France', lang: 'fr',
    contact: ['karim.lenoir@example.org', '06 00 00 00 02'],
    skills: ['Clôture mensuelle', 'TVA', 'Sage 100'],
    languages: ['Français (Native or Bilingual)', 'Anglais (Professional Working)'],
    certifications: [],
    summary: 'Comptable général en PME industrielle, je tiens la comptabilité jusqu’au bilan et j’échange avec l’expert-comptable.',
    jobs: [
      { org: 'Ateliers Exemple SAS', title: 'Comptable général', dates: 'janvier 2020 - Present (6 ans)', place: 'Nantes', lines: [
        'Tenue de la comptabilité générale de deux sociétés, 14 millions d’euros de chiffre d’affaires.',
        'Clôtures mensuelles en cinq jours ouvrés et préparation du bilan avec l’expert-comptable.',
        'Déclarations de TVA mensuelles, y compris intracommunautaire, et liasse fiscale.',
        'Rapprochements bancaires de six comptes et suivi quotidien de la trésorerie.',
        'Passage de la saisie manuelle des factures fournisseurs à la lecture automatique dans Sage 100.',
      ] },
      { org: 'Cabinet Modèle', title: 'Assistant comptable', dates: 'septembre 2016 - décembre 2019 (3 ans 4 mois)', place: 'Rennes', lines: [
        'Saisie et révision des comptes de vingt-cinq clients, artisans et commerçants.',
        'Préparation des déclarations fiscales et sociales sous la responsabilité du chef de mission.',
      ] },
    ],
    schools: ['Université Exemple', 'Diplôme de comptabilité et de gestion · (2013 - 2016)'],
    lies: ['SAP', 'IFRS'],
    offer: `Comptable général (H/F) - Industrie - Nantes

Contexte
Au sein d'une équipe de quatre personnes, vous tenez la comptabilité générale d'une PME industrielle.

Missions
- Tenir la comptabilité générale et réaliser les clôtures mensuelles.
- Établir les déclarations de TVA et préparer la liasse fiscale.
- Effectuer les rapprochements bancaires et suivre la trésorerie.
- Participer au bilan avec l'expert-comptable.

Profil recherché
- Diplôme de comptabilité (DCG ou équivalent) exigé.
- Cinq ans d'expérience en comptabilité générale.
- Maîtrise de Sage 100 ; la connaissance de SAP est un plus.
- Connaissance des normes IFRS appréciée.
- Anglais professionnel.

Conditions
CDI, un jour de télétravail par semaine.
`,
  },
  sales: {
    name: 'Emma Walsh', headline: 'Account Executive', place: 'Dublin, Ireland', lang: 'en',
    contact: ['emma.walsh@example.org', '+353 1 000 0003'],
    skills: ['Contract Negotiation', 'Pipeline Management', 'HubSpot'],
    languages: ['English (Native or Bilingual)', 'French (Limited Working)'],
    certifications: [],
    summary: 'I sell software to mid-sized retailers and stay with them until the renewal.',
    jobs: [
      { org: 'Sample Software Ltd', title: 'Account Executive', dates: 'April 2021 - Present (4 years 9 months)', place: 'Dublin', lines: [
        'Closed 38 new retail accounts in 2024 against a target of 30, with an average contract of 24,000 euros a year.',
        'Ran the full sales cycle from first call to signature, 70 days on average.',
        'Negotiated renewals with purchasing departments and kept 94% of revenue in 2024.',
        'Kept the pipeline in HubSpot and forecast each quarter with the sales director.',
        'Trained four new sales development representatives on discovery calls.',
      ] },
      { org: 'Example Telecom', title: 'Sales Development Representative', dates: 'September 2018 - March 2021 (2 years 7 months)', place: 'Cork', lines: [
        'Made 60 outbound calls a day and booked 15 qualified meetings a month.',
        'Wrote the call script the team of nine used for small business customers.',
      ] },
    ],
    schools: ['Example University', 'Bachelor of Business Studies · (2015 - 2018)'],
    lies: ['Salesforce', 'German'],
    offer: `Senior Account Executive - Retail software - Dublin, hybrid

About the role
You will win new retail customers for our stock management software and grow them.

Responsibilities
- Run the full sales cycle, from prospecting to signature.
- Negotiate contracts with purchasing departments.
- Keep an accurate pipeline and forecast.
- Help onboard junior colleagues.

Requirements
- 4 years of experience in B2B software sales.
- A record of meeting or beating quota.
- Salesforce experience required.
- Contract negotiation skills.
- German is a plus.

Conditions
Permanent contract, two days a week in the office.
`,
  },
};
