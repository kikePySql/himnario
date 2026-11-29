"use strict";
// Lista de reproducción: una lista doblemente enlazada circular.
//
// ¿Por qué esta estructura?
// - Cada canto es un NODO que conoce a su anterior (ant) y a su
//   siguiente (sig). Ir hacia adelante o hacia atrás es seguir un
//   puntero: O(1), sin recorrer nada.
// - «Repetir todo» es cerrar el círculo: la cola apunta a la cabeza y la
//   cabeza a la cola. Al terminar el último canto, sig ya es el primero.
// - Agregar «a continuación» o quitar un canto es reacomodar dos
//   punteros: O(1), sin correr los demás como en un arreglo.
// - El modo aleatorio baraja con Fisher–Yates y vuelve a enlazar. Como
//   el orden barajado queda guardado en los nodos, «anterior» vuelve de
//   verdad al canto que sonó antes, también en aleatorio.

class Nodo {
  constructor(valor) {
    this.valor = valor; // el canto
    this.ant = null;
    this.sig = null;
  }
}

class ListaReproduccion {
  constructor() {
    this.cabeza = null;
    this.cola = null;
    this.actual = null;
    this.tamano = 0;
    this.circular = false; // true con «repetir todo»
    this.original = []; // orden sin barajar, para volver a él
  }

  // Crea la lista desde un arreglo, en O(n).
  cargar(valores, inicio = 0) {
    this.original = [...valores];
    this._enlazar(valores);
    this.actual = this._nodoEn(inicio);
    return this.actual?.valor ?? null;
  }

  _enlazar(valores) {
    this.cabeza = this.cola = null;
    this.tamano = 0;
    for (const v of valores) this._alFinal(new Nodo(v));
    this._cerrar();
  }

  _alFinal(nodo) {
    if (!this.cabeza) {
      this.cabeza = this.cola = nodo;
    } else {
      this.cola.sig = nodo;
      nodo.ant = this.cola;
      this.cola = nodo;
    }
    this.tamano++;
  }

  // Abre o cierra el círculo según «repetir todo».
  _cerrar() {
    if (!this.cabeza) return;
    this.cabeza.ant = this.circular ? this.cola : null;
    this.cola.sig = this.circular ? this.cabeza : null;
  }

  setCircular(si) {
    this.circular = si;
    this._cerrar();
  }

  _nodoEn(i) {
    let n = this.cabeza;
    for (let k = 0; n && k < i; k++) n = n.sig;
    return n;
  }

  siguiente() {
    if (!this.actual?.sig) return null; // fin de la lista
    this.actual = this.actual.sig;
    return this.actual.valor;
  }

  anterior() {
    if (!this.actual?.ant) return null; // ya en el primero
    this.actual = this.actual.ant;
    return this.actual.valor;
  }

  // Salta a un canto que ya está en la lista (O(n): hay que buscarlo).
  irA(predicado) {
    for (const nodo of this._nodos()) {
      if (predicado(nodo.valor)) {
        this.actual = nodo;
        return nodo.valor;
      }
    }
    return null;
  }

  // Mete un canto justo después del actual: «sonará a continuación».
  insertarDespues(valor) {
    const nuevo = new Nodo(valor);
    this.original.push(valor);
    if (!this.actual) {
      this._enlazar([valor]);
      this.actual = this.cabeza;
      return;
    }
    const despues = this.actual.sig;
    const eraCola = this.actual === this.cola;
    this.actual.sig = nuevo;
    nuevo.ant = this.actual;
    nuevo.sig = despues;
    if (despues) despues.ant = nuevo;
    if (eraCola) this.cola = nuevo;
    this.tamano++;
    this._cerrar();
  }

  // Quita un nodo reconectando a sus vecinos.
  quitar(predicado) {
    for (const nodo of this._nodos()) {
      if (!predicado(nodo.valor)) continue;
      if (this.tamano === 1) {
        this.cabeza = this.cola = this.actual = null;
        this.tamano = 0;
        return true;
      }
      if (nodo === this.cabeza) this.cabeza = nodo.sig;
      if (nodo === this.cola) this.cola = nodo.ant;
      if (nodo.ant) nodo.ant.sig = nodo.sig;
      if (nodo.sig) nodo.sig.ant = nodo.ant;
      if (nodo === this.actual) this.actual = nodo.sig || nodo.ant;
      this.tamano--;
      this.original = this.original.filter((v) => v !== nodo.valor);
      this._cerrar();
      return true;
    }
    return false;
  }

  // Aleatorio: Fisher–Yates (cada orden es igual de probable, O(n)).
  // El canto que suena queda de primero para no cortarlo.
  barajar(azar = Math.random) {
    const actual = this.actual?.valor;
    const resto = this.toArray().filter((v) => v !== actual);
    for (let i = resto.length - 1; i > 0; i--) {
      const j = Math.floor(azar() * (i + 1));
      [resto[i], resto[j]] = [resto[j], resto[i]];
    }
    const nuevo = actual === undefined ? resto : [actual, ...resto];
    const original = this.original;
    this._enlazar(nuevo);
    this.original = original;
    this.actual = this.cabeza;
  }

  // Vuelve al orden de antes de barajar, sin perder el canto actual.
  ordenar() {
    const actual = this.actual?.valor;
    this._enlazar(this.original);
    this.actual =
      [...this._nodos()].find((n) => n.valor === actual) || this.cabeza;
  }

  // Recorre de la cabeza hasta dar la vuelta (sirve también en círculo).
  *_nodos() {
    let n = this.cabeza;
    for (let k = 0; n && k < this.tamano; k++, n = n.sig) yield n;
  }

  toArray() {
    return [...this._nodos()].map((n) => n.valor);
  }
}

// Para las pruebas con Node (en el navegador no existe `module`).
if (typeof module !== "undefined") module.exports = { ListaReproduccion };
