import Locacao from '../modelo/locacao.js';
import ItemCacamba from '../modelo/itemCacamba.js';
import Cacamba from '../modelo/cacamba.js';
import contaReceber from '../modelo/contaReceber.js';
import { gerarPdfDinamico } from '../servicos/pdfService.js';
import { gerarCsvDinamico } from '../servicos/planilhaService.js';
import conectar from "../persistencia/conexao.js";
import {enviarEnderecoParaGeocodingAPI} from "../servicos/coordenadasService.js";

const COLUNAS_LOCACAO = [
    { key: 'id', label: 'ID', widthWeight: 0.6 },
    { key: 'cliente', label: 'Cliente', widthWeight: 1.7 },
    { key: 'enderecoEntrega', label: 'Endereço de Entrega', widthWeight: 3.0 },
    { key: 'status', label: 'Status', widthWeight: 1.0 },
    { key: 'dataEntrega', label: 'Entrega', widthWeight: 1.0 },
    { key: 'dataRetiradaPrevista', label: 'Retirada Prev.', widthWeight: 1.1 },
    { key: 'valorFormatado', label: 'Valor (R$)', widthWeight: 1.1 },
];

export default class LocacaoCTRL{
    async gravar(requisicao, resposta){
        const conexao = await conectar();
        try{
            resposta.type("application/json");
            if(requisicao.method === "POST" && requisicao.is('application/json')){
                const dados = requisicao.body;
                const cliente = dados.cliente;
                //const data_pedido = dados.data_pedido;
                const data_entrega = dados.data_entrega;
                const data_retirada_prevista = dados.data_retirada_prevista;
                //const data_retirada_real = dados.data_retirada_real;
                const endereco_entrega = dados.endereco_entrega;
                const valor_total = dados.valor_total;
                const status = dados.status;
                const ativo = dados.ativo;
                const itens = dados.itens;
                if(cliente && data_entrega && data_retirada_prevista && endereco_entrega && valor_total && status && ativo){
                    await conexao.query('BEGIN');
                    try{
                        let locacao;
                        if(status == "ENTREGUE"){
                            const coordenadas = await enviarEnderecoParaGeocodingAPI(endereco_entrega);
                            locacao = new Locacao(0, cliente, itens, data_entrega, data_entrega, data_retirada_prevista, "", endereco_entrega, valor_total, status, coordenadas.latitude, coordenadas.longitude, ativo, "", "");
                        }
                        else
                            locacao = new Locacao(0, cliente, itens, data_entrega, data_entrega, data_retirada_prevista, "", endereco_entrega, valor_total, status, 0, 0, ativo, "", "");
                        await locacao.gravar(conexao);
                        const idLocacaoGerado = locacao.id;

                        for (const item of itens) {
                            let itemCacamba;
                            if(status == "ENTREGUE")
                                itemCacamba = new ItemCacamba(0, locacao, item.cacamba, parseFloat(item.valor_unitario), "", "ALUGADA", item.ativo, "", "");
                            else
                                itemCacamba = new ItemCacamba(0, locacao, item.cacamba, parseFloat(item.valor_unitario), "", status, item.ativo, "", "");
                            await itemCacamba.gravar(conexao);
                            const cacamba = new Cacamba(item.cacamba.id, {}, "", "", "", "", "", "", 0, 0, 0, 0, 0, 0, "", "", "");
                            await cacamba.atualizarEstado("ALUGADA", conexao);
                        }
                        await conexao.query('COMMIT');

                        resposta.status(200).json({
                            "status": true,
                            "codigoGerado": idLocacaoGerado,
                            "mensagem": "Locação e itens registrados com sucesso!"
                        });
                    } catch (erroInterno) {
                        await conexao.query('ROLLBACK');
                        console.error("Erro na transação:", erroInterno);
                        resposta.status(500).json({
                            "status": false,
                            "mensagem": "Erro ao processar itens da locação: " + erroInterno.message
                        });
                    }
                }
                else{
                    resposta.status(400).json({
                        "status":false,
                        "mensagem":"Por favor informe as informações necessárias para a Locação !"
                    });
                }  
            }
            else{
                resposta.status(400).json({
                    "status":false,
                    "mensagem":"Por favor informe o metodo POST para cadastrar uma Locação !"
                });
            }
        }
        catch(error){
            console.error("Erro ao gravar a locação", error);
            throw error;
        }
        finally{conexao.release();}
    }

    async alterar(requisicao, resposta){
        const conexao = await conectar();
        try{
            resposta.type("application/json");
            if((requisicao.method === "PUT" || requisicao.method === "PATCH") && requisicao.is('application/json')){
                const dados = requisicao.body;
                const id = dados.id;
                const cliente = dados.cliente;
                const data_pedido = dados.data_pedido;
                const data_entrega = dados.data_entrega;
                const data_retirada_prevista = dados.data_retirada_prevista;
                // const data_retirada_real = dados.data_retirada_real;
                const endereco_entrega = dados.endereco_entrega;
                const valor_total = dados.valor_total;
                const status = dados.status;
                const status_conta = dados.status_conta;
                // const latitude = dados.latitude;
                // const longitude = dados.longitude;
                const ativo = dados.ativo;
                const ativo_conta = dados.ativo_conta;
                const itens = dados.itens;

                // const origem_tipo = dados.origem_tipo;
                const forma_pagamento = dados.forma_pagamento;
                const descricao = dados.descricao;
                const data_vencimento = dados.data_vencimento;
                if(id && cliente && data_pedido && data_entrega && data_retirada_prevista && /*data_retirada_real &&*/ endereco_entrega && valor_total && status && ativo !== undefined){
                    await conexao.query('BEGIN');
                    try{
                        let locacao;
                        if(dados.mapa){
                            let latitude = dados.latitude;
                            let longitude = dados.longitude;
                            locacao = new Locacao(id, cliente, itens, data_pedido, data_entrega, data_retirada_prevista, null, endereco_entrega, valor_total, status, latitude, longitude, ativo, new Date().toISOString(), "");
                        }
                        else{
                            const coordenadas = await enviarEnderecoParaGeocodingAPI(endereco_entrega);
                            locacao = new Locacao(id, cliente, itens, data_pedido, data_entrega, data_retirada_prevista, null, endereco_entrega, valor_total, status, coordenadas.latitude, coordenadas.longitude, ativo, new Date().toISOString(), "");
                        }
                        if(status == "CONCLUIDA")
                            locacao.data_retirada_real = new Date().toISOString();
                        await locacao.alterar(conexao);
                        //const idLocacaoGerado = locacao.id;

                        for (const item of itens) {
                            const itemBusca = new ItemCacamba(item.id, {}, {}, 0, "", "", "", ""/* atualizado_em */, "");
                            const itemAnterior = await itemBusca.consultar({id: item.id}, conexao);
                            const quantidadeAnterior = itemAnterior.lista.length > 0 ? itemAnterior.lista[0].quantidade : 0;
                            const itemCompra = new ItemCacamba(item.id, locacao, item.cacamba, parseFloat(item.valor_unitario), null, status, item.ativo, new Date().toISOString(), "");
                            if(status == "ENTREGUE")
                                itemCompra.status_item = "ALUGADA";
                            if(status == "CONCLUIDA")
                                itemCompra.data_retirada_real = new Date().toISOString();
                            await itemCompra.alterar(conexao);
                            const cacamba = new Cacamba(item.cacamba.id, {}, "", "", "", "", "", "", 0, 0, 0, 0, 0, 0, "", "", "");
                            const result = await cacamba.consultar({} , conexao);
                            status == "CONCLUIDA" ? await cacamba.atualizarEstado("DISPONIVEL", conexao) : await cacamba.atualizarEstado(result.lista[0].status, conexao);
                        }
                        if(status == "CONCLUIDA"){
                            let conta;
                            if(status_conta == "PAGO")
                                conta = new contaReceber(0, cliente, "LOCAÇÃO", valor_total, forma_pagamento, data_vencimento, new Date().toISOString(), descricao, status_conta, ativo_conta, "", "");
                            else
                                conta = new contaReceber(0, cliente, "LOCAÇÃO", valor_total, forma_pagamento, data_vencimento, null, descricao, status_conta, ativo_conta, "", "");
                            conta.gravar(conexao);
                        }
                        await conexao.query('COMMIT');

                        resposta.status(200).json({
                            "status": true,
                            "mensagem": "Locação e itens atualizados com sucesso!"
                        });
                    } catch (erroInterno) {
                        await conexao.query('ROLLBACK');
                        console.error("Erro na transação:", erroInterno);
                        resposta.status(500).json({
                            "status": false,
                            "mensagem": "Erro ao processar itens da locação: " + erroInterno.message
                        });
                    }
                }
                else{
                    resposta.status(400).json({
                        "status":false,
                        "mensagem":"Por favor informe os dados necessários para alterar a Locação !"
                    });
                }  
            }
            else{
                resposta.status(400).json({
                    "status":false,
                    "mensagem":"Por favor informe o metodo PUT para alterar a Locação !"
                });
            }
        }
        catch(error){
            console.error("Erro ao alterar a locação", error);
            throw error;
        }
        finally{conexao.release();}
    }

    async excluir(requisicao, resposta){
        const conexao = await conectar();
        try{
            resposta.type("application/json");
            if(requisicao.method === "DELETE" && requisicao.is('application/json')){
                const dados = requisicao.body;
                const id = dados.id;
                const itens = dados.itens;
                if(id){

                    await conexao.query('BEGIN');
                    try{

                        for (const item of itens) {
                            const itemCacamba = new ItemCacamba(item.id, {}, {}, 0, "", "", "", "", "");
                            await itemCacamba.excluir(conexao);
                            const cacamba = new Cacamba(item.cacamba.id, {}, {}, "", "", "", "", "", 0, 0, 0, 0, 0, 0, "", "", "");
                            await cacamba.atualizarEstado(item.cacamba.status, conexao);
                        }

                        //const compra = new Compra(id, [], fornecedor, data_compra, valor_total, status, ativo,  new Date().toISOString(), "");
                        const locacao = new Locacao(id, {}, [], "", "", "", "", "", 0, "", 0, 0, "", "", "");
                        await locacao.excluir(conexao);
                        const idLocacaoGerado = locacao.id;

                        
                        await conexao.query('COMMIT');

                        resposta.status(200).json({
                            "status": true,
                            "mensagem": "Locação e itens deletados com sucesso!"
                        });
                    } catch (erroInterno) {
                        await conexao.query('ROLLBACK');
                        console.error("Erro na transação:", erroInterno);
                        resposta.status(500).json({
                            "status": false,
                            "mensagem": "Erro ao deletar itens da locação: " + erroInterno.message
                        });
                    }
                }
                else{
                    resposta.status(400).json({
                        "status":false,
                        "mensagem":"Por favor informe o codigo da Locação !"
                    });
                }  
            }
            else{
                resposta.status(400).json({
                    "status":false,
                    "mensagem":"Por favor informe o metodo DELETE para deletar uma Locação !"
                });
            }
        }
        catch(error){
            console.error("Erro ao excluir a Locação", error);
            throw error;
        }
        finally{conexao.release();}
    }

    async consultar(requisicao, resposta){
        const conexao = await conectar();
        try{
            resposta.type("application/json");
            if(requisicao.method === "POST" && requisicao.is('application/json')){
                const dados = requisicao.body;
                const filtros = [ "limit", "offset", "consulta", "status_cacamba", "dataInicio", "dataFim" ];
                const id = dados.id;
                const cliente = dados.cliente;
                //const usuario = dados.usuario;
                //const data_compra = dados.data_compra;
                //const valor_total = dados.valor_total;
                const status = dados.status;
                const itens = dados.itens;
                const ativo = dados.ativo;
                let filtroFinal = {};
                for(const i in filtros){
                    if(filtros[i] == "limit" || filtros[i] == "offset")
                        filtroFinal[filtros[i]] = parseInt(dados[filtros[i]], 10);// || 0;
                    else
                        filtroFinal[filtros[i]] = dados[filtros[i]];
                }
                if(id || cliente || status || ativo !== undefined){
                    const locacao = new Locacao(id, cliente, itens, "", "", "", "", "", 0, status, 0, 0, ativo, "", "");
                    locacao.consultar(filtroFinal, conexao).then((resultado) => {
                        resposta.status(200).json({
                            "status":true,
                            "mensagem":"Locação consultada com sucesso !",
                            "listaLocacoes": resultado.lista,
                            "totalRegistros": resultado.total
                        })
                    }).catch((erro) => {
                        resposta.status(500).json({
                            "status":false,
                            "mensagem":"Erro ao consultar a Locação: "+erro.message
                        })
                    });
                }
                else{
                    resposta.status(400).json({
                        "status":false,
                        "mensagem":"Por favor informe alguma informação da Locação !"
                    });
                }
            }
        }
        catch(error){
            console.error("Erro ao consultar a Locação", error);
            throw error;
        }
        finally{conexao.release();}
    }

    async exportar(requisicao, resposta){
        const conexao = await conectar();
        try{
            resposta.type("application/json");
            if(requisicao.method === "POST" && requisicao.is('application/json')){
                const dados = requisicao.body;
                const filtros = [ "limit", "offset", "consulta", "dataInicio", "dataFim"];
                const id = dados.id;
                const cliente = dados.cliente;
                //const usuario = dados.usuario;
                //const data_compra = dados.data_compra;
                //const valor_total = dados.valor_total;
                const status = dados.status;
                const itens = dados.itens;
                const ativo = dados.ativo;
                let filtroFinal = {};
                for(const i in filtros){
                    if(filtros[i] == "limit" || filtros[i] == "offset")
                        filtroFinal[filtros[i]] = parseInt(dados[filtros[i]], 10);// || 0;
                    else
                        filtroFinal[filtros[i]] = dados[filtros[i]];
                }
                if(id || cliente || usuario || ativo !== undefined){
                    const formato = String(dados.formato || 'excel').toLowerCase();
                    const locacao = new Locacao(id, cliente, itens, "", "", "", "", "", 0, status, 0, 0, ativo, "", "");
                    
                    locacao.consultar(filtroFinal, conexao).then((resultado) => {
                        const totalGeral = resultado.total;
                        let totalFormatado = 0;
                        for (const v of resultado.lista) {
                            const valor = Number(v.valor_total);
                            if (!Number.isNaN(valor)) {
                                totalFormatado += valor;
                            }
                        }
                        totalFormatado = totalFormatado.toFixed(2).replace('.', ',');

                        let arquivo;

                        const linhas = resultado.lista.map((v) => ({
                            id: v.id,
                            cliente: v.cliente.nome,
                            enderecoEntrega: v.endereco_entrega,
                            status: v.status,
                            dataEntrega: v.data_entrega ? new Date(v.data_entrega).toLocaleDateString('pt-BR') : '',
                            dataRetiradaPrevista: v.data_retirada_prevista ? new Date(v.data_retirada_prevista).toLocaleDateString('pt-BR') : '',
                            valorFormatado: Number(v.valor_total || 0).toFixed(2).replace('.', ','),
                        }));

                        if (formato === 'pdf') {
                            arquivo = gerarPdfDinamico({
                                companyName: 'Madrugada Caçambas e Materiais para Construção LTDA',
                                title: 'Relatório de Locações',
                                subtitle: `Registros: ${linhas.length} | Gerado em: ${new Date().toLocaleDateString('pt-BR')}`,
                                columns: COLUNAS_LOCACAO,
                                rows: linhas,
                                summaryLines: [`Total de locacações: R$ ${totalFormatado}`],
                                fileName: 'relatorio-locacoes.pdf',
                            });
                        } 
                        else {
                            arquivo = gerarCsvDinamico(linhas, {
                                columns: COLUNAS_LOCACAO.map(({ key, label }) => ({ key, label })),
                                separator: ';',
                                fileName: 'relatorio-locacoes.csv',
                            });
                        }

                        resposta.setHeader('Content-Type', arquivo.contentType);
                        resposta.setHeader('Content-Disposition', `attachment; filename="${arquivo.fileName}"`);
                        resposta.setHeader('Content-Length', arquivo.buffer.length);
                        resposta.status(200).send(arquivo.buffer);
                    }).catch((erro) => {
                        resposta.status(500).json({
                            "status":false,
                            "mensagem":"Erro ao exportar a Locação: "+erro.message
                        })
                    });
                }
                else{
                    resposta.status(400).json({
                        "status":false,
                        "mensagem":"Por favor informe alguma informação da Locação !"
                    });
                }
            }
        }
        catch(error){
            console.error("Erro ao exportar a Locação", error);
            throw error;
        }
        finally{conexao.release();}
    }
}