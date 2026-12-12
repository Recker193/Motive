import { useSyncExternalStore } from 'react'

// Add a key to `en` first; other languages fall back to it when a key is missing.
const en = {
  tagline: 'Frontend foundation scaffold. Application shell arrives in the next issue.',
  language: 'Language',
  plugins: 'Integrations',
  noPlugins: 'No integrations registered. Add plugins.json to the engine.',
  pluginsError: 'Engine not reachable.',
  kits: 'Brand kits',
  noKits: 'No kits yet. Pick a colour and a scheme, name it and save.',
  kitName: 'Kit name',
  baseColour: 'Base colour',
  scheme: 'Scheme',
  save: 'Save kit',
  remove: 'Delete',
  template: 'Template',
  editCopy: 'Edit a copy',
  pickColour: 'Pick a colour',
  addColour: 'Add colour',
  removeColour: 'Remove colour',
  layouts: 'layouts',
  tabFiles: 'Files',
  tabTasks: 'Tasks',
  tabKits: 'Kits',
  tabIntegrations: 'Integrations',
  username: 'Username',
  password: 'Password',
  signIn: 'Sign in',
  signInFirst: 'Sign in to use files, tasks and chat.',
  recent: 'Recent files',
  search: 'Search files',
  allKinds: 'All kinds',
  folders: 'Folders',
  newFolder: 'New folder',
  allFiles: 'All files',
  unfiled: 'Unfiled',
  autoOrganise: 'Auto-organise',
  tagsLabel: 'Tags',
  addTags: 'Add tags (comma separated)',
  moveTo: 'Move to',
  noFiles: 'No files yet. Drop a file anywhere.',
  dropHint: 'Drop files to add them to the project',
  uploaded: 'uploaded and sorted',
  organised: 'files organised',
  taskTitle: 'Task',
  assignee: 'Assigned to',
  due: 'Due',
  remindAt: 'Remind me',
  addTask: 'Add task',
  brief: 'Describe the work and I will split it into tasks',
  people: 'People (comma separated)',
  makeAssignments: 'Make assignments',
  todo: 'To do',
  doing: 'Doing',
  done: 'Done',
  fileCount: 'files',
  reminders: 'Reminders',
  dismiss: 'Dismiss',
  noTasks: 'No tasks yet.',
  chat: 'Assistant',
  chatPlaceholder: 'Ask for a poster, a check, a task…',
  send: 'Send',
  working: 'Working…',
  chatError: 'The assistant is not available. Check the backend key.',
  role: 'Role',
  main: 'Main',
  secondary: 'Secondary',
  tertiary: 'Tertiary',
  accent: 'Accent',
  subaccent: 'Sub-accent',
  background: 'Background',
  ink: 'Text colour',
  mood: 'Mood words (comma separated)',
  preview: 'Kit preview',
  kitRule: '3-6 colours: 1-2 main, 2-4 secondary, 0-2 tertiary',
}
type Key = keyof typeof en

export const LANGS = {
  en: 'English',
  ro: 'Română',
  fr: 'Français',
  de: 'Deutsch',
  es: 'Español',
  it: 'Italiano',
} as const
export type Lang = keyof typeof LANGS

const dict: Record<Lang, Partial<Record<Key, string>>> = {
  en,
  ro: { tagline: 'Schelet de bază al interfeței. Structura aplicației vine în următorul task.', language: 'Limbă', plugins: 'Integrări', noPlugins: 'Nicio integrare înregistrată. Adaugă plugins.json în engine.', pluginsError: 'Engine-ul nu poate fi contactat.', kits: 'Kituri de brand', noKits: 'Niciun kit încă. Alege o culoare și o schemă, dă-i un nume și salvează.', kitName: 'Nume kit', baseColour: 'Culoare de bază', scheme: 'Schemă', save: 'Salvează kitul', remove: 'Șterge', template: 'Șablon', editCopy: 'Editează o copie', pickColour: 'Alege o culoare', addColour: 'Adaugă culoare', removeColour: 'Elimină culoarea', layouts: 'layout-uri', tabFiles: 'Fișiere', tabTasks: 'Sarcini', tabKits: 'Kituri', tabIntegrations: 'Integrări', username: 'Utilizator', password: 'Parolă', signIn: 'Autentificare', signInFirst: 'Autentifică-te pentru fișiere, sarcini și chat.', recent: 'Fișiere recente', search: 'Caută fișiere', allKinds: 'Toate tipurile', folders: 'Foldere', newFolder: 'Folder nou', allFiles: 'Toate fișierele', unfiled: 'Neclasate', autoOrganise: 'Organizare automată', tagsLabel: 'Etichete', addTags: 'Adaugă etichete (separate prin virgulă)', moveTo: 'Mută în', noFiles: 'Niciun fișier încă. Trage un fișier oriunde.', dropHint: 'Lasă fișierele aici ca să le adaugi în proiect', uploaded: 'încărcat și sortat', organised: 'fișiere organizate', taskTitle: 'Sarcină', assignee: 'Atribuit lui', due: 'Termen', remindAt: 'Amintește-mi', addTask: 'Adaugă sarcina', brief: 'Descrie lucrarea și o împart în sarcini', people: 'Persoane (separate prin virgulă)', makeAssignments: 'Creează atribuiri', todo: 'De făcut', doing: 'În lucru', done: 'Gata', fileCount: 'fișiere', reminders: 'Mementouri', dismiss: 'Închide', noTasks: 'Nicio sarcină încă.', chat: 'Asistent', chatPlaceholder: 'Cere un poster, o verificare, o sarcină…', send: 'Trimite', working: 'Lucrez…', chatError: 'Asistentul nu este disponibil. Verifică cheia din backend.', role: 'Rol', main: 'Principală', secondary: 'Secundară', tertiary: 'Terțiară', accent: 'Accent', subaccent: 'Sub-accent', background: 'Fundal', ink: 'Culoarea textului', mood: 'Cuvinte de stare (separate prin virgulă)', preview: 'Previzualizare kit', kitRule: '3-6 culori: 1-2 principale, 2-4 secundare, 0-2 terțiare' },
  fr: { tagline: "Squelette de base de l'interface. La structure de l'application arrive au prochain ticket.", language: 'Langue', plugins: 'Intégrations', noPlugins: 'Aucune intégration enregistrée. Ajoutez plugins.json au moteur.', pluginsError: 'Moteur injoignable.', kits: 'Kits de marque', noKits: 'Aucun kit. Choisissez une couleur et un schéma, nommez-le et enregistrez.', kitName: 'Nom du kit', baseColour: 'Couleur de base', scheme: 'Schéma', save: 'Enregistrer le kit', remove: 'Supprimer', template: 'Modèle', editCopy: 'Modifier une copie', pickColour: 'Choisir une couleur', addColour: 'Ajouter une couleur', removeColour: 'Retirer la couleur', layouts: 'mises en page' },
  de: { tagline: 'Grundgerüst der Oberfläche. Die Anwendungsstruktur folgt im nächsten Ticket.', language: 'Sprache', plugins: 'Integrationen', noPlugins: 'Keine Integrationen registriert. Füge plugins.json zur Engine hinzu.', pluginsError: 'Engine nicht erreichbar.', kits: 'Marken-Kits', noKits: 'Noch keine Kits. Wähle Farbe und Schema, benenne es und speichere.', kitName: 'Kit-Name', baseColour: 'Grundfarbe', scheme: 'Schema', save: 'Kit speichern', remove: 'Löschen', template: 'Vorlage', editCopy: 'Kopie bearbeiten', pickColour: 'Farbe wählen', addColour: 'Farbe hinzufügen', removeColour: 'Farbe entfernen', layouts: 'Layouts' },
  es: { tagline: 'Estructura base de la interfaz. El armazón de la aplicación llega en la siguiente tarea.', language: 'Idioma', plugins: 'Integraciones', noPlugins: 'No hay integraciones registradas. Añade plugins.json al motor.', pluginsError: 'Motor no accesible.', kits: 'Kits de marca', noKits: 'Aún no hay kits. Elige un color y un esquema, ponle nombre y guarda.', kitName: 'Nombre del kit', baseColour: 'Color base', scheme: 'Esquema', save: 'Guardar kit', remove: 'Eliminar', template: 'Plantilla', editCopy: 'Editar una copia', pickColour: 'Elegir un color', addColour: 'Añadir color', removeColour: 'Quitar color', layouts: 'diseños' },
  it: { tagline: "Struttura di base dell'interfaccia. La struttura dell'app arriva nel prossimo task.", language: 'Lingua', plugins: 'Integrazioni', noPlugins: 'Nessuna integrazione registrata. Aggiungi plugins.json al motore.', pluginsError: 'Motore non raggiungibile.', kits: 'Kit del brand', noKits: 'Nessun kit. Scegli un colore e uno schema, dagli un nome e salva.', kitName: 'Nome del kit', baseColour: 'Colore base', scheme: 'Schema', save: 'Salva kit', remove: 'Elimina', template: 'Modello', editCopy: 'Modifica una copia', pickColour: 'Scegli un colore', addColour: 'Aggiungi colore', removeColour: 'Rimuovi colore', layouts: 'layout' },
}

const isLang = (s: string | null): s is Lang => !!s && s in LANGS
const initial = (): Lang => {
  const saved = localStorage.getItem('lang')
  if (isLang(saved)) return saved
  const nav = navigator.language.slice(0, 2)
  return isLang(nav) ? nav : 'en'
}

let current = initial()
const subs = new Set<() => void>()

export function setLang(l: Lang) {
  current = l
  localStorage.setItem('lang', l)
  document.documentElement.lang = l
  subs.forEach((f) => f())
}

export function useI18n() {
  const lang = useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => current,
  )
  return { lang, t: (k: Key) => dict[lang][k] ?? en[k] }
}
