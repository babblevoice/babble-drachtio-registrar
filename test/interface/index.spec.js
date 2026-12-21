
const calculateauth = require( "../util/auth.js" ).calculateauth

const expect = require( "chai" ).expect

const events = require( "events" )

const store = require( "../../lib/store.js" )
const Request = require( "../mock/request.js" )

const Registrar = require( "../../index.js" )
const sipauth = require( "@babblevoice/babble-drachtio-auth" )


describe( "interface", function() {
  it( "register, auth, event then check store", async function() {

    /*
    |---------reg (expires 3600)------>|(1)
    |<--------407 proxy auth-----------|(2)
    |-----reg ( expires 3600 w-auth)-->|(3)
    |<--------200 ok-------------------|(4)
    */
    const ourevents = []
    let cb
    const options = {
      srf: {
        use: ( method, fn ) => {
          expect( method ).to.equal( "register" )
          cb = fn
        }
      },
      userlookup: ( username, realm ) => {
        expect( username ).to.equal( "bob" )
        expect( realm ).to.equal( "dummy.com" )
        return {
          "secret": "biloxi",
          "display": "Kermit Frog"
        }
      },
      em: new events.EventEmitter()
    }
    const registrar = new Registrar( options )

    const regevent = new Promise( ( resolve ) => {
      options.em.on( "register", ( i ) => {
        resolve( i )
      } )
    } )

    const res = {
      send: ( code, body ) => {
        ourevents.push( { code, body } )
      }
    }

    /* Step 1. send register */
    let req = Request.create()
    cb( req, res )

    /* Step 3. now auth against auth request */
    const pa = ourevents[ 0 ].body.headers[ "Proxy-Authenticate" ]
    req = Request.create()
    calculateauth( req, pa )
    req.set( "Expires", "3600" )
    cb( req, res )

    const reginfo = await regevent

    /* check we can get the auth object */
    const u = registrar.getauth( req )
    expect( u ).to.be.a( "object" )

    /* Finally check */
    expect( ourevents[ 0 ].code ).to.equal( 407 ) /* (2) */
    expect( ourevents[ 1 ].code ).to.equal( 200 ) /* (4) */
    expect( ourevents[ 1 ].body.headers.Expires ).to.equal( 3600 )

    expect( reginfo ).to.be.a( "object" )
    expect( reginfo.uuid ).to.be.a( "string" )
    expect( reginfo.initial ).to.be.a( "boolean" ).to.be.true
    expect( reginfo.callid ).to.be.a( "string" ).to.equal( "some_call-id" )
    expect( reginfo.contacts ).to.be.a( "array" )
    expect( reginfo.contacts ).to.be.a( "array" ).to.have.lengthOf( 1 )
    expect( reginfo.contacts[ 0 ] ).to.be.a( "string" )
    expect( reginfo.auth ).to.be.a( "object" )
    expect( reginfo.auth.username ).to.be.a( "string" ).to.equal( "bob" )
    expect( reginfo.auth.realm ).to.be.a( "string" ).to.equal( "dummy.com" )
    expect( reginfo.auth.uri ).to.be.a( "string" ).to.equal( "bob@dummy.com" )
    expect( reginfo.auth.display ).to.be.a( "string" ).to.equal( "Kermit Frog" )
    expect( reginfo.expires ).to.be.a( "number" ).to.equal( 3600 )
    expect( reginfo.registeredat ).to.be.a( "number" )
    expect( reginfo.expiresat ).to.be.a( "number" )
    expect( reginfo.expiresin ).to.be.a( "number" ).to.equal( 3600 )
    expect( reginfo.stale ).to.be.a( "boolean" ).to.be.false
    expect( reginfo.network ).to.be.a( "object" )
    expect( reginfo.network.source_address ).to.be.a( "string" ).to.equal( "some_source_address" )
    expect( reginfo.network.source_port ).to.be.a( "number" ).to.equal( 5060 )
    expect( reginfo.network.protocol ).to.be.a( "string" ).to.equal( "some_protocol" )


    let user = await registrar.user( "dummy.com", "bob" )
    expect( user ).to.be.a( "array" ).to.have.lengthOf( 1 )

    user = await registrar.user( "bob@dummy.com" )
    expect( user ).to.be.a( "array" ).to.have.lengthOf( 1 )

    let domain = await registrar.users( "dummy.com" )

    expect( domain ).to.be.a( "array" ).to.have.lengthOf( 1 )

    store.get( req ).destroy()

    domain = await registrar.users( "dummy.com" )

    expect( domain ).to.be.a( "array" ).to.have.lengthOf( 0 )
  } )

  it( "register, auth then wait for stale and check flag", async function() {

    /*
    |---------reg (expires 3600)------>|(1)
    |<--------407 proxy auth-----------|(2)
    |-----reg ( expires 3600 w-auth)-->|(3)
    |<--------200 ok-------------------|(4)
    Wait - is stale flag set
    */
    const ourevents = []
    let cb
    const options = {
      srf: {
        use: ( method, fn ) => {
          expect( method ).to.equal( "register" )
          cb = fn
        }
      },
      userlookup: ( username, realm ) => {
        expect( username ).to.equal( "bob" )
        expect( realm ).to.equal( "dummy.com" )
        return {
          "secret": "biloxi",
          "display": "Kermit Frog"
        }
      },
      em: new events.EventEmitter(),
      staletime: 0
    }

    // this is needed
    // eslint-disable-next-line no-unused-vars
    const registrar = new Registrar( options )

    const regevent = new Promise( ( resolve ) => {
      options.em.on( "register", ( i ) => {
        resolve( i )
      } )
    } )

    const res = {
      send: ( code, body ) => {
        ourevents.push( { code, body } )
      }
    }

    new Registrar( options )

    /* Step 1. send register */
    let req = Request.create()
    cb( req, res )

    /* Step 3. now auth against auth request */
    const pa = ourevents[ 0 ].body.headers[ "Proxy-Authenticate" ]
    req = Request.create()
    calculateauth( req, pa )
    req.set( "Expires", "3600" )
    cb( req, res )

    let reginfo = await regevent

    /* Finally check */
    expect( ourevents[ 0 ].code ).to.equal( 407 ) /* (2) */
    expect( ourevents[ 1 ].code ).to.equal( 200 ) /* (4) */
    expect( ourevents[ 1 ].body.headers.Expires ).to.equal( 3600 )

    expect( reginfo.stale ).to.be.a( "boolean" ).to.be.false

    await new Promise( ( r ) => { setTimeout( () => r(), 1100 ) } )

    const r = store.get( req )
    reginfo = r.info()
    expect( reginfo.stale ).to.be.a( "boolean" ).to.be.true

    expect( r ).to.be.a( "object" )
    r.destroy()
  } )

  it( "register, auth then wait for expires and check cleaned up", async function() {

    /*
    |---------reg (expires 3600)------>|(1)
    |<--------407 proxy auth-----------|(2)
    |-----reg ( expires 3600 w-auth)-->|(3)
    |<--------200 ok-------------------|(4)
    Wait - until expires
    */
    const ourevents = []
    let cb
    const options = {
      srf: {
        use: ( method, fn ) => {
          expect( method ).to.equal( "register" )
          cb = fn
        }
      },
      userlookup: ( username, realm ) => {
        expect( username ).to.equal( "bob" )
        expect( realm ).to.equal( "dummy.com" )
        return {
          "secret": "biloxi",
          "display": "Kermit Frog"
        }
      },
      em: new events.EventEmitter(),
      minexpires: 1
    }

    // this is needed
    // eslint-disable-next-line no-unused-vars
    const registrar = new Registrar( options )

    const regevent = new Promise( ( resolve ) => {
      options.em.on( "register", ( i ) => {
        resolve( i )
      } )
    } )

    const unregevent = new Promise( ( resolve ) => {
      options.em.on( "unregister", ( i ) => {
        resolve( i )
      } )
    } )

    const res = {
      send: ( code, body ) => {
        ourevents.push( { code, body } )
      }
    }

    new Registrar( options )
    /* Step 1. send register */
    let req = Request.create()
    cb( req, res )

    /* Step 3. now auth against auth request */
    const pa = ourevents[ 0 ].body.headers[ "Proxy-Authenticate" ]
    req = Request.create()
    calculateauth( req, pa )
    req.set( "Expires", "1" )
    cb( req, res )

    await regevent

    /* Finally check */
    expect( ourevents[ 0 ].code ).to.equal( 407 ) /* (2) */
    expect( ourevents[ 1 ].code ).to.equal( 200 ) /* (4) */
    expect( ourevents[ 1 ].body.headers.Expires ).to.equal( 1 )

    const reginfo = await unregevent

    expect( reginfo ).to.be.a( "object" )
    expect( store.get( req ) ).to.be.false
  } )

  it( "register, auth then send expire", async function() {

    /*
    |---------reg (expires 3600)------>|(1)
    |<--------407 proxy auth-----------|(2)
    |-----reg ( expires 3600 w-auth)-->|(3)
    |<--------200 ok-------------------|(4)
    |-----reg ( expires 0 w-auth)----->|(5)
    |<--------200 ok-------------------|(6)
    */
    const ourevents = []
    let cb
    const options = {
      srf: {
        use: ( method, fn ) => {
          expect( method ).to.equal( "register" )
          cb = fn
        }
      },
      userlookup: ( username, realm ) => {
        expect( username ).to.equal( "bob" )
        expect( realm ).to.equal( "dummy.com" )
        return {
          "secret": "biloxi",
          "display": "Kermit Frog"
        }
      },
      em: new events.EventEmitter()
    }

    // this is needed
    // eslint-disable-next-line no-unused-vars
    const registrar = new Registrar( options )


    const regevent = new Promise( ( resolve ) => {
      options.em.on( "register", ( i ) => {
        resolve( i )
      } )
    } )

    const unregevent = new Promise( ( resolve ) => {
      options.em.on( "unregister", ( i ) => {
        resolve( i )
      } )
    } )

    const res = {
      send: ( code, body ) => {
        ourevents.push( { code, body } )
      }
    }

    new Registrar( options )
    /* Step 1. send register */
    let req = Request.create()
    cb( req, res )

    /* Step 3. now auth against auth request */
    const pa = ourevents[ 0 ].body.headers[ "Proxy-Authenticate" ]
    req = Request.create()
    calculateauth( req, pa )
    req.set( "Expires", "3600" )
    cb( req, res )

    await regevent

    /* Step 5 */
    req = Request.create()
    calculateauth( req, pa, 2 )
    req.set( "Expires", "0" )
    cb( req, res )

    /* Finally check */
    expect( ourevents[ 0 ].code ).to.equal( 407 ) /* (2) */
    expect( ourevents[ 1 ].code ).to.equal( 200 ) /* (4) */
    expect( ourevents[ 1 ].body.headers.Expires ).to.equal( 3600 )
    expect( ourevents[ 1 ].code ).to.equal( 200 ) /* (6) */

    const reginfo = await unregevent

    expect( reginfo ).to.be.a( "object" )
    expect( store.get( req ) ).to.be.false
  } )

  describe( "a REGISTER with no realm (SIP-305)", function() {

    /*
      A registered phone whose next REGISTER (same call-id) has a From with no
      realm: it gets 403 and is unregistered now, not after authtimeout. Each
      test leaves nothing in the store, even if it fails.
    */
    afterEach( function() {
      store.clear()
    } )

    /**
     * Register and auth bob@dummy.com.
     |---------reg (expires 3600)------>|
     |<--------407 proxy auth-----------|
     |-----reg ( expires 3600 w-auth)-->|
     |<--------200 ok-------------------|
     */
    async function registerbob() {
      const ourevents = []
      let cb
      const options = {
        srf: {
          use: ( method, fn ) => {
            expect( method ).to.equal( "register" )
            cb = fn
          }
        },
        userlookup: ( username, realm ) => {
          expect( username ).to.equal( "bob" )
          expect( realm ).to.equal( "dummy.com" )
          return {
            "secret": "biloxi",
            "display": "Kermit Frog"
          }
        },
        authtimeout: 60000,
        em: new events.EventEmitter()
      }
      const registrar = new Registrar( options )

      const regevent = new Promise( ( resolve ) => options.em.on( "register", resolve ) )
      const unregevent = new Promise( ( resolve ) => options.em.on( "unregister", resolve ) )

      /* one per request, like drachtio-srf */
      const newres = () => {
        const res = {
          finalResponseSent: false,
          send: ( code, body ) => {
            ourevents.push( { code, body } )
            if( 200 <= code ) res.finalResponseSent = true
          }
        }
        return res
      }

      cb( Request.create(), newres() )

      const pa = ourevents[ 0 ].body.headers[ "Proxy-Authenticate" ]
      const req = Request.create()
      calculateauth( req, pa )
      req.set( "Expires", "3600" )
      cb( req, newres() )

      await regevent
      expect( await registrar.users( "dummy.com" ) ).to.have.lengthOf( 1 )

      return { registrar, ourevents, newres, pa, unregevent, reg: store.get( req ), send: ( req ) => cb( req, newres() ) }
    }

    /**
     * @param { object } req
     * @returns { object } - req with its From changed to one with no realm
     */
    function dotless( req ) {
      req.set( "From", "<sip:bob@dummycom>;tag=12345" )
      req._setparsedheader( "from", { "name": undefined, "uri": "sip:bob@dummycom", "params": { "tag": "12345" } } )
      return req
    }

    it( "a re-REGISTER with no credentials", async function() {
      const { registrar, ourevents, unregevent, send } = await registerbob()

      const req = dotless( Request.create() )
      req.set( "Expires", "3600" )
      send( req )

      const reginfo = await unregevent

      expect( ourevents.map( ( e ) => e.code ) ).to.deep.equal( [ 407, 200, 403 ] )
      expect( ourevents[ 2 ].body ).to.equal( "Unknown domain" )
      expect( reginfo.auth.realm ).to.equal( "dummy.com" )
      expect( store.get( req ) ).to.be.false
      expect( await registrar.users( "dummy.com" ) ).to.have.lengthOf( 0 )
    } )

    it( "a re-REGISTER whose nonce has gone stale", async function() {
      const { registrar, ourevents, pa, unregevent, reg, send } = await registerbob()

      /* the nonce has been used too often: auth would challenge again, with
        stale=true, but cannot without a realm */
      reg._auth._maxcnonces = 0
      const req = Request.create()
      calculateauth( req, pa, 2 )
      req.set( "Expires", "3600" )
      await send( dotless( req ) )

      const reginfo = await unregevent

      expect( ourevents.map( ( e ) => e.code ) ).to.deep.equal( [ 407, 200, 403 ] )
      expect( ourevents[ 2 ].body ).to.equal( "Unknown domain" )
      expect( reginfo.auth.realm ).to.equal( "dummy.com" )
      expect( reg._timers.regauth ).to.be.undefined
      expect( store.get( req ) ).to.be.false
      expect( await registrar.users( "dummy.com" ) ).to.have.lengthOf( 0 )
    } )
  } )
  it( "register with minexpires", async function() {
    /*
    |---------reg (expires 60)-------->|
    |<--------407 proxy auth-----------|
    |---------reg (expires 60 w-auth)->|
    |<--------423 interval too brief---|
    |-----reg ( expires 3600 w-auth)-->|
    |<--------------200 ok-------------|
    */

    const ourevents = []
    let cb

    const options = {
      srf: {
        use: ( method, fn ) => {
          expect( method ).to.equal( "register" )
          cb = fn
        }
      },
      userlookup: ( username, realm ) => {
        expect( username ).to.equal( "bob" )
        expect( realm ).to.equal( "dummy.com" )
        return {
          "secret": "biloxi",
          "display": "Kermit Frog"
        }
      },
      em: new events.EventEmitter(),
      minexpires: 3600
    }

    // this is needed
    // eslint-disable-next-line no-unused-vars
    const registrar = new Registrar( options )

    const regevent = new Promise( ( resolve ) => {
      options.em.on( "register", ( i ) => {
        resolve( i )
      } )
    } )


    let res
    const event423 = new Promise( ( resolve ) => {
      res = {
        send: ( code, body ) => {
          ourevents.push( { code, body } )
          if( 423 == code ) resolve()
        }
      }
    } )

    new Registrar( options )
    /* Step 1. send register */
    let req = Request.create()
    cb( req, res )

    /* Step 2. now auth against auth request */
    const pa = ourevents[ 0 ].body.headers[ "Proxy-Authenticate" ]
    req = Request.create()
    calculateauth( req, pa )
    req.set( "Expires", "60" )
    cb( req, res )

    await event423

    req = Request.create()
    req.set( "Expires", "3600" )
    calculateauth( req, pa, 2 )

    cb( req, res )

    await regevent

    /* Finally check */
    expect( ourevents[ 0 ].code ).to.equal( 407 )
    expect( ourevents[ 1 ].code ).to.equal( 423 )
    expect( ourevents[ 2 ].code ).to.equal( 200 )
    expect( ourevents[ 2 ].body.headers.Expires ).to.equal( 3600 )

    store.get( req ).destroy()
  } )

  it( "register with regping and all auth", async function() {
    /*
    |---------reg (expires 3600)------>|(1)
    |<--------407 proxy auth-----------|(2)
    |-------reg (expires 3600 w-auth)->|(3)
    |<--------------200 ok-------------|(4)
    |-------reg (expires 60 w-auth)--->|(5)
    |<--------------200 ok-------------|(6)
    We should only receive the one event.
    */

    const ourevents = []
    let cb
    let userlookupcount = 0

    const options = {
      srf: {
        use: ( method, fn ) => {
          expect( method ).to.equal( "register" )
          cb = fn
        }
      },
      userlookup: ( username, realm ) => {
        userlookupcount++
        expect( username ).to.equal( "bob" )
        expect( realm ).to.equal( "dummy.com" )
        return {
          "secret": "biloxi",
          "display": "Kermit Frog"
        }
      },
      em: new events.EventEmitter(),
      regping: 60
    }

    // this is needed
    // eslint-disable-next-line no-unused-vars
    const registrar = new Registrar( options )

    let registerevent = 0
    let regeventresolve
    const regevent = new Promise( ( r ) => { regeventresolve = r } )

    options.em.on( "register", ( i ) => {
      if( 0 === registerevent ) regeventresolve( i )
      registerevent++
    } )

    new Registrar( options )
    let req = Request.create()

    const res = {
      send: ( code, body ) => {
        ourevents.push( { code, body } )
      }
    }

    /* Step 1. send register */
    cb( req, res )

    /* Step 3. now auth against auth request */
    const pa = ourevents[ 0 ].body.headers[ "Proxy-Authenticate" ]
    req = Request.create()
    calculateauth( req, pa )
    req.set( "Expires", "3600" )
    cb( req, res )

    await regevent

    await new Promise( ( r ) => { setTimeout( () => r(), 20 ) } )

    /* Step 5 */
    req = Request.create()
    calculateauth( req, pa, 2 )
    req.set( "Expires", "60" )
    cb( req, res )

    await new Promise( ( r ) => { setTimeout( () => r(), 20 ) } )

    /* Finally check */
    expect( ourevents[ 0 ].code ).to.equal( 407 )
    expect( ourevents[ 1 ].code ).to.equal( 200 )
    expect( ourevents[ 1 ].body.headers.Expires ).to.equal( 60 )
    expect( ourevents[ 2 ].code ).to.equal( 200 )
    expect( ourevents[ 2 ].body.headers.Expires ).to.equal( 60 )
    expect( userlookupcount ).to.equal( 1 )
    expect( registerevent ).to.equal( 1 )

    store.get( req ).destroy()

  } )

  it( "register then options ping and check ping time is updated", async function() {
    /*
    |---------reg (expires 3600)------>|(1)
    |<--------407 proxy auth-----------|(2)
    |-------reg (expires 3600 w-auth)->|(3)
    |<--------------200 ok-------------|(4)
    Wait
    |<--------------options------------|(4)
    |---------------200 ok------------>|(4)
    */

    const ourevents = []
    let cb

    let optionspromiseresolve
    const optionspromise = new Promise( ( r ) => optionspromiseresolve = r )

    const options = {
      srf: {
        use: ( method, fn ) => {
          expect( method ).to.equal( "register" )
          cb = fn
        },
        request: ( uri, options, requesthandler ) => {
          optionspromiseresolve( { uri, options, requesthandler })
        }
      },
      userlookup: ( username, realm ) => {
        expect( username ).to.equal( "bob" )
        expect( realm ).to.equal( "dummy.com" )
        return {
          "secret": "biloxi",
          "display": "Kermit Frog"
        }
      },
      em: new events.EventEmitter(),
      optionsping: 1
    }

    // this is needed
    // eslint-disable-next-line no-unused-vars
    const registrar = new Registrar( options )

    let registerevent = 0
    let regeventresolve
    const regevent = new Promise( ( r ) => { regeventresolve = r } )

    options.em.on( "register", ( i ) => {
      if( 0 === registerevent ) regeventresolve( i )
      registerevent++
    } )


    const res = {
      send: ( code, body ) => {
        ourevents.push( { code, body } )
      }
    }

    new Registrar( options )
    /* Step 1. send register */
    let req = Request.create()
    cb( req, res )

    /* Step 3. now auth against auth request */
    const pa = ourevents[ 0 ].body.headers[ "Proxy-Authenticate" ]
    req = Request.create()
    calculateauth( req, pa )
    req.set( "Expires", "3600" )
    cb( req, res )

    await regevent

    const preping = store.get( req ).ping
    const optionspacket = await optionspromise

    optionspacket.requesthandler( false, {
      "on": ( event, cb ) => {
        expect( event ).to.equal( "response" )
        cb( { "status": 200 } )
      }
    } )

    const postping = store.get( req ).ping

    /* Finally check */
    expect( ourevents[ 0 ].code ).to.equal( 407 ) /* (2) */
    expect( ourevents[ 1 ].code ).to.equal( 200 ) /* (4) */
    expect( ourevents[ 1 ].body.headers.Expires ).to.equal( 3600 )

    expect( optionspacket.uri ).to.equal( "sip:1000@some_source_address:5060;rinstance=302da93c3a2ae72b;transport=UDP" )
    expect( optionspacket.options ).to.have.property( "method" ).that.is.a( "string" )
    expect( optionspacket.options.method ).to.equal( "OPTIONS" )

    expect( optionspacket.options ).to.have.property( "headers" ).that.is.a( "object" )
    expect( optionspacket.options.headers ).to.have.property( "Subject" ).that.is.a( "string" )
    expect( optionspacket.options.headers.Subject ).to.equal( "OPTIONS Ping" )

    expect( preping ).to.not.equal( postping )

    store.get( req ).destroy()
  } )


  it( "fail register auth and check event", async function() {
    /*
    |---------reg (expires 3600)------>|(1)
    |<--------407 proxy auth-----------|(2)
    |-------reg (expires 3600 w-auth)->|(3)
    |<--------------403----------------|(4)
    */

    const ourevents = []
    let cb

    const options = {
      srf: {
        use: ( method, fn ) => {
          expect( method ).to.equal( "register" )
          cb = fn
        },
        request: () => {
        }
      },
      userlookup: ( username, realm ) => {
        expect( username ).to.equal( "bob" )
        expect( realm ).to.equal( "dummy.com" )
        return {
          "secret": "biloxi",
          "display": "Kermit Frog"
        }
      },
      em: new events.EventEmitter(),
      optionsping: 1
    }

    // this is needed
    // eslint-disable-next-line no-unused-vars
    const registrar = new Registrar( options )

    let registerfailedevent = 0
    let failauthobject
    let regeventresolve
    const regevent = new Promise( ( r ) => { regeventresolve = r } )

    options.em.on( "register.auth.failed", ( i ) => {
      failauthobject = i
      if( 0 === registerfailedevent ) regeventresolve( i )
      registerfailedevent++
    } )

    options.em.on( "register", () => {
      /* this cannot happen */
      expect( false ).to.be.true
    } )


    const res = {
      send: ( code, body ) => {
        ourevents.push( { code, body } )
      }
    }

    new Registrar( options )
    /* Step 1. send register */
    let req = Request.create()
    cb( req, res )

    /* Step 3. answer our challenge, with the wrong password: credentials for
       a nonce we didn't give are challenged again, not refused (SIP-329) */
    const pa = ourevents[ 0 ].body.headers[ "Proxy-Authenticate" ]
    req = Request.create()
    calculateauth( req, pa, 1, "wrongpassword" )
    req.set( "Expires", "3600" )
    cb( req, res )

    await regevent

    /* Finally check */
    expect( ourevents[ 0 ].code ).to.equal( 407 ) /* (2) */
    expect( ourevents[ 1 ].code ).to.equal( 403 ) /* (4) */
    expect( registerfailedevent ).to.equal( 1 )

    expect( failauthobject ).to.be.an( "object" )
    expect( failauthobject.network.source_address ).to.equal( "some_source_address" )
  } )

  it( "polycom fail reg - captured", async function() {

    /*
    |---------reg (expires 3600)------>|(1)
    |<--------401 auth-----------------|(2)
    |-------reg (expires 3600 w-auth)->|(3)
    |<--------------200----------------|(4)
    */

    const ourevents = []
    const options = {
      proxy: false,
      regping: 30,
      srf: {
        use: () => {}
      },
      userlookup: ( username, realm ) => {
        ourevents.push( { username, realm } )
        return { username, realm, secret: "sometestsecret" }
      }
    }

    const registrar = new Registrar( options )

    const res = {
      send: ( code, options ) => ourevents.push( { code, options } )
    }

    /* Step 1. send register */
    const req = {
      method: "REGISTER",
      msg: {
        method: "REGISTER",
        uri: "sip:pierrefouquet.babblevoice.com;transport=udp"
      },
      get: ( hdr ) => {
        switch ( hdr ) {
        case "call-id": return "01ebbfc2e6918432f26ce15ef56c01d1"
        case "via": return "SIP/2.0/UDP 82.71.31.12:52917;branch=z9hG4bK86290e16B257FE95"
        case "User-Agent": return "PolycomVVX-VVX_350-UA/5.9.5.0614"
        case "Allow": return ""
        }
      },
      getParsedHeader: ( hdr ) => {
        switch ( hdr ) {
        case "from": return { uri: "sip:1013@pierrefouquet.babblevoice.com" }
        case "Contact": return [ { uri: "sip:1013@82.71.31.12:52917", params: { methods: "INVITE,ACK,BYE,CANCEL,OPTIONS,INFO,MESSAGE,SUBSCRIBE,NOTIFY,PRACK,UPDATE,REFER" } } ]
        }
      },
      has: ( hdr ) => {
        switch( hdr ) {
        case "User-Agent": return true
        case "from": return true
        case "allow": return true
        case "contact": return true
        }
      },
      source_address: "82.71.31.12",
      source_port: 52917,
      protocol: "udp"
    }
    
    registrar._reg( req, res )

    /* Step 2 */
    expect( ourevents[ 0 ].code ).to.equal( 401 )

    /* Step 3 */
    delete req.registrar

    req.get = ( hdr ) => {
      switch ( hdr ) {
      case "call-id": return "01ebbfc2e6918432f26ce15ef56c01d1"
      case "via": return "SIP/2.0/UDP 82.71.31.12:52917;branch=z9hG4bK86290e16B257FE95"
      case "User-Agent": return "PolycomVVX-VVX_350-UA/5.9.5.0614"
      case "Allow": return
      case "Expires": return "3600"
      case "Authorization": return "Digest username=\"1013\", realm=\"pierrefouquet.babblevoice.com\", nonce=\"7d4b7aa44cda192fecad03e48a45ca59\", qop=auth, cnonce=\"nrQhP0p3w8fjTMn\", nc=00000001, opaque=\"59ea226be29c979bb10105e8ba654779\", uri=\"sip:pierrefouquet.babblevoice.com;transport=udp\", response=\"ab709ea589a580790e2e1cea141f7107\", algorithm=MD5"
      case "Contact": return "<sip:1013@82.71.31.12:52917;transport=udp>;methods=\"INVITE,ACK,BYE,CANCEL,OPTIONS,INFO,MESSAGE,SUBSCRIBE,NOTIFY,PRACK,UPDATE,REFER\""
      }
    }

    req.getParsedHeader = ( hdr ) => {
      switch ( hdr ) {
      case "from": return { uri: "sip:1013@pierrefouquet.babblevoice.com" }
      case "Contact": return [ { uri: "sip:1013@82.71.31.12:52917", params: { methods: "INVITE,ACK,BYE,CANCEL,OPTIONS,INFO,MESSAGE,SUBSCRIBE,NOTIFY,PRACK,UPDATE,REFER" } } ]
      }
    }

    req.has = ( hdr ) => {
      switch( hdr ) {
      case "User-Agent": return true
      case "from": return true
      case "Authorization": return true
      case "Contact": return true
      case "Expires": return true
      }
    }

    /* fool our auth */
    const r = store.get( req )
    r._auth._nonce = "7d4b7aa44cda192fecad03e48a45ca59"
    r._auth._opaque = "59ea226be29c979bb10105e8ba654779"

    await registrar._reg( req, res )

    expect( ourevents[ 1 ].username ).to.equal( "1013" )
    expect( ourevents[ 1 ].realm ).to.equal( "pierrefouquet.babblevoice.com" )
    expect( ourevents[ 2 ].code ).to.equal( 200 )
    expect( r.allow.length ).to.equal( 12 )

    r.destroy()

  } )

  describe( "credentials for a nonce the registration didn't give (SIP-329)", function() {

    /* a challenge nobody here made: the phone's last call's, say */
    const elsewhere = "Digest realm=\"dummy.com\", algorithm=MD5, qop=\"auth\", " +
      "nonce=\"0123456789abcdef0123456789abcdef\", opaque=\"fedcba9876543210fedcba9876543210\", stale=false"

    let cb, ourevents, emitted, options, registrar

    beforeEach( function() {
      ourevents = []
      emitted = []
      options = {
        srf: {
          use: ( method, fn ) => { cb = fn }
        },
        userlookup: () => ( { "secret": "biloxi", "display": "Kermit Frog" } ),
        em: new events.EventEmitter()
      }
      for( const ev of [ "register", "unregister", "register.auth.failed" ] ) {
        options.em.on( ev, () => emitted.push( ev ) )
      }
      registrar = new Registrar( options )
    } )

    afterEach( function() {
      store.clear()
    } )

    const res = { send: ( code, body ) => ourevents.push( { code, body } ) }

    /**
     * Send a REGISTER, signed for challenge if given
     * @param { string } [ challenge ] - the Proxy-Authenticate to answer
     * @param { number } [ nc ]
     */
    async function register( challenge, nc = 1 ) {
      const req = Request.create()
      if( challenge ) calculateauth( req, challenge, nc )
      req.set( "Expires", "3600" )
      await cb( req, res )
      return req
    }

    /** @param { number } i */
    function challengeof( i ) {
      return ourevents[ i ].body.headers[ "Proxy-Authenticate" ]
    }

    /** @param { string } challenge */
    function nonceof( challenge ) {
      return /nonce="(.+?)"/.exec( challenge )[ 1 ]
    }

    it( "a refresh signed for another nonce is challenged with a new one, and the registration is kept", async function() {
      /*
      |---------reg------------------------>|
      |<--------407 (nonce A)---------------|
      |---------reg (A, nc 1)-------------->|
      |<--------200-------------------------|
      |---------reg (elsewhere's nonce)---->|
      |<--------407 (nonce B, stale=false)--|
      |---------reg (B, nc 1)-------------->|
      |<--------200-------------------------|
      */
      await register()
      const a = challengeof( 0 )
      const req = await register( a )
      expect( ourevents[ 1 ].code ).to.equal( 200 )
      const reg = store.get( req )

      await register( elsewhere )
      expect( ourevents[ 2 ].code ).to.equal( 407 )
      const b = challengeof( 2 )
      expect( nonceof( b ) ).to.not.equal( nonceof( a ) )
      expect( nonceof( b ) ).to.not.equal( nonceof( elsewhere ) )
      expect( b ).to.include( "stale=false" )

      expect( store.get( req ), "still registered while challenged" ).to.equal( reg )
      expect( await registrar.user( "dummy.com", "bob" ) ).to.have.lengthOf( 1 )

      await register( b )
      expect( ourevents[ 3 ].code ).to.equal( 200 )
      expect( store.get( req ) ).to.equal( reg )
      expect( await registrar.user( "dummy.com", "bob" ) ).to.have.lengthOf( 1 )
      /* a refresh emits nothing: no unregister, no auth failure */
      expect( emitted ).to.deep.equal( [ "register" ] )
      expect( ourevents ).to.have.lengthOf( 4 )
    } )

    it( "an answer to the first challenge signed for another nonce is challenged again, not refused", async function() {
      await register()
      expect( ourevents[ 0 ].code ).to.equal( 407 )

      const req = await register( elsewhere )
      expect( ourevents[ 1 ].code ).to.equal( 407 )
      const b = challengeof( 1 )
      expect( nonceof( b ) ).to.not.equal( nonceof( challengeof( 0 ) ) )

      await register( b )
      expect( ourevents[ 2 ].code ).to.equal( 200 )
      expect( await registrar.user( "dummy.com", "bob" ) ).to.have.lengthOf( 1 )
      expect( store.get( req ) ).to.be.an( "object" )
      expect( emitted ).to.deep.equal( [ "register" ] )
    } )

    it( "a refresh with the wrong password for our own nonce is still refused, and ends the registration", async function() {
      await register()
      const a = challengeof( 0 )
      const req = await register( a )
      expect( ourevents[ 1 ].code ).to.equal( 200 )

      const bad = Request.create()
      calculateauth( bad, a, 2, "wrongpassword" )
      bad.set( "Expires", "3600" )
      await cb( bad, res )

      expect( ourevents[ 2 ].code ).to.equal( 403 )
      expect( store.get( req ) ).to.be.false
      expect( await registrar.user( "dummy.com", "bob" ) ).to.have.lengthOf( 0 )
      expect( emitted ).to.deep.equal( [ "register", "register.auth.failed", "unregister" ] )
    } )

    it( "a refresh that repeats nc with the right password is challenged with stale=true, and the registration is kept", async function() {
      /* a Grandstream HT801 sends nc 1 on every refresh of our nonce
      |---------reg------------------------>|
      |<--------407 (nonce A)---------------|
      |---------reg (A, nc 1)-------------->|
      |<--------200-------------------------|
      |---------reg (A, nc 1 again)-------->|
      |<--------407 (nonce B, stale=true)---|
      |---------reg (B, nc 1)-------------->|
      |<--------200-------------------------|
      */
      await register()
      const a = challengeof( 0 )
      const req = await register( a )
      expect( ourevents[ 1 ].code ).to.equal( 200 )
      const reg = store.get( req )

      await register( a, 1 )
      expect( ourevents[ 2 ].code ).to.equal( 407 )
      const b = challengeof( 2 )
      expect( nonceof( b ) ).to.not.equal( nonceof( a ) )
      expect( b ).to.include( "stale=true" )

      expect( store.get( req ), "still registered while challenged" ).to.equal( reg )
      expect( await registrar.user( "dummy.com", "bob" ) ).to.have.lengthOf( 1 )

      await register( b, 1 )
      expect( ourevents[ 3 ].code ).to.equal( 200 )
      expect( store.get( req ) ).to.equal( reg )
      expect( await registrar.user( "dummy.com", "bob" ) ).to.have.lengthOf( 1 )
      expect( emitted ).to.deep.equal( [ "register" ] )
      expect( ourevents ).to.have.lengthOf( 4 )
    } )

    it( "a refresh that repeats nc with the wrong password is still refused, and ends the registration", async function() {
      await register()
      const a = challengeof( 0 )
      const req = await register( a )
      expect( ourevents[ 1 ].code ).to.equal( 200 )

      const bad = Request.create()
      calculateauth( bad, a, 1, "wrongpassword" )
      bad.set( "Expires", "3600" )
      await cb( bad, res )

      expect( ourevents[ 2 ].code ).to.equal( 403 )
      expect( store.get( req ) ).to.be.false
      expect( await registrar.user( "dummy.com", "bob" ) ).to.have.lengthOf( 0 )
      expect( emitted ).to.deep.equal( [ "register", "register.auth.failed", "unregister" ] )
    } )
  } )

  describe( "a REGISTER naming another user on the same registration (SIP-342)", function() {

    /* Username and realm cannot change in the same registration: a REGISTER
      on its Call-ID and source that names another user gets 403 Inconsistent
      and ends it. It leaves the store from under its own user, and its
      unregister names that user. */

    let cb, ourevents, unregisters, options, registrar

    beforeEach( function() {
      ourevents = []
      unregisters = []
      options = {
        srf: {
          use: ( method, fn ) => { cb = fn }
        },
        userlookup: () => ( { "secret": "biloxi", "display": "Kermit Frog" } ),
        em: new events.EventEmitter()
      }
      options.em.on( "unregister", ( info ) => unregisters.push( info ) )
      registrar = new Registrar( options )
    } )

    afterEach( function() {
      store.clear()
    } )

    const res = { send: ( code, body ) => ourevents.push( { code, body } ) }

    it( "is refused, and the registration leaves the store under its own user", async function() {
      let req = Request.create()
      req.set( "Expires", "3600" )
      await cb( req, res )
      expect( ourevents[ 0 ].code ).to.equal( 407 )
      const challenge = ourevents[ 0 ].body.headers[ "Proxy-Authenticate" ]

      req = Request.create()
      calculateauth( req, challenge, 1 )
      req.set( "Expires", "3600" )
      await cb( req, res )
      expect( ourevents[ 1 ].code ).to.equal( 200 )
      expect( await registrar.user( "dummy.com", "bob" ) ).to.have.lengthOf( 1 )

      /* the same Call-ID and source, answering the nonce the registration has, as alice */
      const other = Request.create()
      calculateauth( other, challenge, 2, "biloxi", "alice" )
      other.set( "Expires", "3600" )
      await cb( other, res )

      expect( ourevents[ 2 ] ).to.deep.equal( { code: 403, body: "Inconsistent" } )
      expect( store.get( req ) ).to.be.false
      expect( await registrar.user( "dummy.com", "bob" ) ).to.have.lengthOf( 0 )
      expect( await registrar.user( "dummy.com", "alice" ) ).to.have.lengthOf( 0 )
      expect( registrar.getauth( req ) ).to.be.undefined
      expect( store.stats() ).to.deep.equal( { bycallid: 0, bydomain: 0 } )

      expect( unregisters ).to.have.lengthOf( 1 )
      expect( unregisters[ 0 ].auth.username ).to.equal( "bob" )
    } )
  } )

  describe( "a REGISTER refused for its credentials (SIP-343)", function() {

    /* A user we cannot find and a wrong password get the same 403, so a
      phone cannot learn from it which users exist. The log says which. */

    let cb, ourevents

    beforeEach( function() {
      ourevents = []
      const options = {
        srf: {
          use: ( method, fn ) => { cb = fn }
        },
        /* bob, and nobody else */
        userlookup: ( username ) => "bob" === username ? { "secret": "biloxi", "display": "Kermit Frog" } : undefined,
        em: new events.EventEmitter()
      }
      new Registrar( options )
    } )

    afterEach( function() {
      store.clear()
    } )

    const res = { send: ( code, body ) => ourevents.push( { code, body } ) }

    /**
     * A REGISTER, challenged, then answered.
     * @param { string } password
     * @param { string } username
     * @returns { Promise< object > } - the response to the answer, and what was logged
     */
    async function refused( password, username ) {
      ourevents = []
      let req = Request.create()
      req.set( "Expires", "3600" )
      await cb( req, res )
      expect( ourevents[ 0 ].code ).to.equal( 407 )

      req = Request.create()
      calculateauth( req, ourevents[ 0 ].body.headers[ "Proxy-Authenticate" ], 1, password, username )
      req.set( "Expires", "3600" )

      const logged = []
      const consoleerror = console.error
      console.error = ( ...args ) => logged.push( args )
      try {
        await cb( req, res )
      } finally {
        console.error = consoleerror
      }

      expect( ourevents ).to.have.lengthOf( 2 )
      expect( store.get( req ) ).to.be.false
      return { response: ourevents[ 1 ], logged }
    }

    it( "a user we cannot find and a wrong password get the same 403, and the log tells them apart", async function() {
      const nouser = await refused( "biloxi", "alice" )
      const wrongpassword = await refused( "wrongpassword", "bob" )

      expect( nouser.response ).to.deep.equal( { code: 403, body: "Forbidden" } )
      expect( wrongpassword.response ).to.deep.equal( nouser.response )
      expect( nouser.logged ).to.deep.equal( [
        [ "REGISTER from some_source_address:5060 refused: no user alice@dummy.com" ]
      ] )
      expect( wrongpassword.logged ).to.deep.equal( [
        [ "REGISTER from some_source_address:5060 refused: wrong credentials for bob@dummy.com" ]
      ] )
    } )
  } )
} )
