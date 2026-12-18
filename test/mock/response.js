

class Response {

  constructor() {
    this.messagesent = []
  }

  send( code, options ) {
    this.messagesent.push( {
      "code": code,
      "options": options
    } )
  }

  /* as drachtio-srf: true once a final (2xx-6xx) response is sent */
  get finalResponseSent() {
    return this.messagesent.some( ( m ) => 200 <= m.code )
  }

  static create() {
    return new Response()
  }
}

module.exports = Response
