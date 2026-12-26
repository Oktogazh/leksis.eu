// How the browser proves to the API which account it acts for (ADR-0025): AT Protocol service
// auth. The account's own PDS signs a token for one audience and one method
// (`com.atproto.server.getServiceAuth`), and the API checks it against the account's DID document.

/** The audience of every token meant for the Leksis API. */
export const LEKSIS_SERVICE_DID = "did:web:leksis.eu";

/** The method a token is asked for: one per route, so that a token for one opens no other. */
export const ACCOUNT_METHODS = {
  /** GET /courses/:plugin/lessons/:lesson, beyond the free ones, or for the owner of a private plugin. */
  getLesson: "eu.leksis.course.getLesson",
  /** The course editor, `/editor/:plugin…`: for the plugin's owner alone. */
  editorCourse: "eu.leksis.editor.getCourse",
  editorSaveCourse: "eu.leksis.editor.saveCourse",
  editorLesson: "eu.leksis.editor.getLesson",
  editorSaveLesson: "eu.leksis.editor.saveLesson",
  editorPreview: "eu.leksis.editor.previewCourse",
  editorPreviewLesson: "eu.leksis.editor.previewLesson",
  editorPreviewNext: "eu.leksis.editor.previewExercise",
  editorSentences: "eu.leksis.editor.getSentences",
  editorCheck: "eu.leksis.editor.checkCourse",
  editorPublish: "eu.leksis.editor.publishCourse",
  editorDiscard: "eu.leksis.editor.discardChanges",
  editorExport: "eu.leksis.editor.exportCourse",
  editorVersions: "eu.leksis.editor.getVersions",
  editorRestore: "eu.leksis.editor.restoreVersion",
  /** GET /editor/:plugin/learners: who follows the course. */
  editorLearners: "eu.leksis.editor.getLearners",
  /** GET and POST /editor, POST /editor/:plugin/delete: courses not published yet, for whoever started them. */
  editorOwnCourses: "eu.leksis.editor.getOwnCourses",
  editorStart: "eu.leksis.editor.startCourse",
  editorDelete: "eu.leksis.editor.deleteCourse",
  /** PUT /corpora/:corpus/languages/:tag, for anyone on an open corpus. */
  addCorpusLanguage: "eu.leksis.corpus.addLanguage",
  /** PUT /corpora/:corpus/closed: its owner alone. */
  closeCorpus: "eu.leksis.corpus.setClosed",
  /** PUT /corpora/:corpus/levels: whoever may edit its sentences. */
  setCorpusLevels: "eu.leksis.corpus.setLevels",
  /** PUT /corpora/plugins/:plugin/maintainers: its owner alone. */
  setMaintainers: "eu.leksis.corpus.setMaintainers",
  /** POST /corpora/import: a corpus from its files, for the accounts that may bring one in. */
  importCorpus: "eu.leksis.corpus.importCorpus",
  /** POST /corpora/:corpus/files: translations of a corpus, one file for each language: its owner alone. */
  importTranslations: "eu.leksis.corpus.importTranslations",
  /** POST /corpora/:corpus/delete, POST /corpora/plugins/:plugin/delete: the owner alone. */
  deleteCorpus: "eu.leksis.corpus.deleteCorpus",
  /** GET /corpora/own, POST /corpora/:corpus/added, GET /corpora/:corpus/edit, DELETE and PUT /corpora/:corpus/edit/:address: its owner alone. */
  getOwnCorpora: "eu.leksis.corpus.getOwnCorpora",
  editSentences: "eu.leksis.corpus.editSentences",
  addSentence: "eu.leksis.corpus.addSentence",
  removeSentence: "eu.leksis.corpus.removeSentence",
  putSentenceBack: "eu.leksis.corpus.putSentenceBack",
  /** GET /corpora/:corpus/sentences/:address/comments with the hidden ones, and PUT /corpora/:corpus/comments/hidden: the same. */
  getComments: "eu.leksis.corpus.getComments",
  hideComment: "eu.leksis.corpus.hideComment",
  /** PUT /learn/me/account: this browser's learner session is the account's. */
  linkLearner: "eu.leksis.learn.linkAccount",
  /** DELETE /learn/me/data: everything the server holds of the account's learning, on every device. */
  deleteLearnerData: "eu.leksis.learn.deleteData",
  /** GET /corpora/:corpus/sentences/:address with `voter`: what one's own votes weigh. */
  getOwnVotes: "eu.leksis.corpus.getOwnVotes",
  /** GET /leaderboards/me: one's own places. */
  getOwnPlaces: "eu.leksis.leaderboard.getOwnPlaces",
} as const;
export type AccountMethod = (typeof ACCOUNT_METHODS)[keyof typeof ACCOUNT_METHODS];
