import Venda from "../modelo/venda.js";
import contaReceber from "../modelo/contaReceber.js";
import { gerarPdfDinamico } from '../servicos/pdfService.js';
import { gerarCsvDinamico } from '../servicos/planilhaService.js';
import conectar from "../persistencia/conexao.js";

function obterDataLocal(date = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const COLUNAS_CONTA_RECEBER = [
    { key: 'id', label: 'ID', widthWeight: 0.6 },
    { key: 'cliente', label: 'Cliente', widthWeight: 2.0 },
    { key: 'endereco', label: 'Endereço', widthWeight: 2.8 },
    { key: 'origem', label: 'Origem', widthWeight: 1.0 },
    { key: 'pagamento', label: 'Pagamento', widthWeight: 1.1 },
    { key: 'vencimento', label: 'Vencimento', widthWeight: 1.1 },
    { key: 'status', label: 'Status', widthWeight: 1.0 },
    { key: 'valorFormatado', label: 'Valor (R$)', widthWeight: 1.2 },
];

export default class ContaReceberCTRL{
    
    async gravar(requisicao, resposta){
        const conexao = await conectar();
        try{
            resposta.type("application/json");
            if(requisicao.method === "POST" && requisicao.is('application/json')){
                const dados = requisicao.body;
                const cliente = dados.cliente;
                const origem_tipo = dados.origem_tipo;
                const valor_total = dados.valor_total;
                const forma_pagamento = dados.forma_pagamento;
                const descricao = dados.descricao;
                const status = dados.status;
                const ativo = dados.ativo;
                if(cliente && origem_tipo && valor_total && forma_pagamento && descricao && status && ativo !== undefined){
                    const conta = new contaReceber(0, cliente, origem_tipo, valor_total, forma_pagamento, obterDataLocal() , "", descricao, status, ativo, "", "");
                    if(status == "PAGO")
                        conta.data_pagamento = new Date().toISOString();
                    await conexao.query('BEGIN');
                    try{
                        conta.gravar(conexao);//.then(()=>{
                        await conexao.query('COMMIT');
                        resposta.status(200).json({
                            "status":true,
                            "codigoGerado":conta.id,
                            "mensagem":"Conta a Receber incluída com sucesso !"
                        })
                    }catch (erroInterno) {
                        await conexao.query('ROLLBACK');
                        console.error("Erro na transação:", erroInterno);
                        resposta.status(500).json({
                            "status": false,
                            "mensagem": "Erro ao processar o Tipo de Caçamba: " + erroInterno.message
                        });
                    }
                }
                else{
                    resposta.status(400).json({
                        "status":false,
                        "mensagem":"Por favor informe as informações necessárias para o Tipo de Caçamba !"
                    });
                }
            }
            else{
                resposta.status(400).json({
                    "status":false,
                    "mensagem":"Por favor informe o metodo POST para cadastrar um Tipo de Caçamba !"
                });
            }
        }
        catch(error){
            console.error("Erro ao gravar o Tipo de Caçamba", error);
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
                const origem_tipo = dados.origem_tipo;
                const valor_total = dados.valor_total;
                const forma_pagamento = dados.forma_pagamento;
                const data_vencimento = dados.data_vencimento;
                const descricao = dados.descricao;
                // const data_pagamento = dados.data_pagamento;
                const status = dados.status;
                const ativo = dados.ativo;
                if(id && cliente && origem_tipo && valor_total && forma_pagamento && data_vencimento && descricao && status && ativo !== undefined){
                    const agora = new Date();
                    const offsetMs = agora.getTimezoneOffset() * 60000;
                    const dataHoraLocal = new Date(agora.getTime() - offsetMs);

                    const timestampParaPostgres = dataHoraLocal.toISOString().slice(0, 19).replace('T', ' ');
                    const conta = new contaReceber(id, cliente, origem_tipo, valor_total, forma_pagamento, data_vencimento, obterDataLocal(), descricao, status, ativo, timestampParaPostgres, "");

                    await conexao.query('BEGIN');
                    try{
                        conta.alterar(conexao);//.then(()=>{
                        await conexao.query('COMMIT');
                            resposta.status(200).json({
                            "status":true,
                            "codigoAlterado":conta.id,
                            "mensagem":"Conta alterada com sucesso !"
                        })
                    
                    }catch (erroInterno) {
                        await conexao.query('ROLLBACK');
                        console.error("Erro na transação:", erroInterno);
                        resposta.status(500).json({
                            "status": false,
                            "mensagem": "Erro ao processar a Conta: " + erroInterno.message
                        });
                    }
                }
                else{
                    resposta.status(400).json({
                        "status":false,
                        "mensagem":"Por favor informe as informações necessárias para a Conta !"
                    });
                }
            }
            else{
                resposta.status(400).json({
                    "status":false,
                    "mensagem":"Por favor informe o metodo PUT ou PATCH para alterar uma Conta !"
                });
            }
        }
        catch(error){
            console.error("Erro ao alterar a Conta", error);
            throw error;
        }
        finally{conexao.release();}
    }

    /*async excluir(requisicao, resposta){
        const conexao = await conectar();
        try{
            resposta.type("application/json");
            if(requisicao.method === "DELETE" && requisicao.is('application/json')){
                const dados = requisicao.body;
                const id = dados.id;
                if(id){
                    const tipo = new tipoCacamba(id, "", 0, 0, "", "", "", "");
                    await conexao.query('BEGIN');
                    try{
                        tipo.excluir(conexao);//.then(()=>{
                        await conexao.query('COMMIT');
                        resposta.status(200).json({
                            "status":true,
                            "mensagem":"Tipo de Caçamba excluída com sucesso !"
                        })
                        
                    }catch (erroInterno) {
                        await conexao.query('ROLLBACK');
                        console.error("Erro na transação:", erroInterno);
                        resposta.status(500).json({
                            "status": false,
                            "mensagem": "Erro ao processar o Tipo de Caçamba: " + erroInterno.message
                        });
                    }
                }
                else{
                    resposta.status(400).json({
                        "status":false,
                        "mensagem":"Por favor informe o ID do Tipo de Caçamba a ser excluído !"
                    });
                }
            }
            else{
                resposta.status(400).json({
                    "status":false,
                    "mensagem":"Por favor informe o metodo DELETE para excluir um Tipo de Caçamba !"
                });
            }
        }
        catch(error){
            console.error("Erro ao excluir o Tipo de Caçamba", error);
            throw error;
        }
        finally{conexao.release();}
    }*/

    async consultar(requisicao, resposta){
        const conexao = await conectar();
        try{
            resposta.type("application/json");
            if(requisicao.method === "POST" && requisicao.is('application/json')){
                const filtros = [ "limit", "offset", "consulta", "data_vencimento_inicial"];
                const dados = requisicao.body;
                const id = dados.id;
                const cliente = dados.nome;
                const origem_tipo = dados.origem_tipo;
                const data_vencimento = dados.data_vencimento;
                const status = dados.status;
                const ativo = dados.ativo;
                let filtroFinal = {};
                for(const i in filtros){
                    if(filtros[i] == "limit" || filtros[i] == "offset")
                        filtroFinal[filtros[i]] = parseInt(dados[filtros[i]], 10);// || 0;
                    else
                        filtroFinal[filtros[i]] = dados[filtros[i]];
                }
                if(cliente || origem_tipo || data_vencimento || status || ativo !== undefined){
                    const conta = new contaReceber(id, cliente, origem_tipo, "", "", data_vencimento, "", "", status, ativo, "", "");
                    conta.consultar(filtroFinal, conexao).then((resultado)=>{
                        if(resultado){
                            resposta.status(200).json({
                                "status":true,
                                "mensagem":"Contas a receber consultadas com sucesso !",
                                "listaFinanceiros": resultado.lista,
                                "totalRegistros": resultado.total
                            })
                        }
                        else{
                            resposta.status(404).json({
                                "status":false,
                                "mensagem":"Contas a receber não encontrada !"
                            })
                        }
                    }).catch((erro) => {
                        resposta.status(500).json({
                            "status":false,
                            "mensagem":"Erro ao consultar a Conta a Receber: "+erro.message
                        })
                    });
                }
                else{
                    resposta.status(400).json({
                        "status":false,
                        "mensagem":"Por favor informe o ID do Conta a receber a ser consultado !"
                    });
                }
            }
            else{
                resposta.status(400).json({
                    "status":false,
                    "mensagem":"Por favor informe o metodo GET para consultar uma Conta a Receber !"
                });
            }
        }
        catch(error){
            console.error("Erro ao consultar a Conta a Receber", error);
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
                const filtros = [ "limit", "offset", "consulta"];
                const id = dados.id;
                const cliente = dados.nome;
                const origem_tipo = dados.origem_tipo;
                const data_vencimento = dados.data_vencimento;
                const status = dados.status;
                const ativo = dados.ativo;
                let filtroFinal = {};
                for(const i in filtros){
                    if(filtros[i] == "limit" || filtros[i] == "offset")
                        filtroFinal[filtros[i]] = parseInt(dados[filtros[i]], 10);// || 0;
                    else
                        filtroFinal[filtros[i]] = dados[filtros[i]];
                }
                if(id || cliente || ativo !== undefined){
                    const formato = String(dados.formato || 'excel').toLowerCase();
                    const conta = new contaReceber(id, cliente, origem_tipo, "", "", data_vencimento, "", "", status, ativo, "", "");
                    
                    conta.consultar(filtroFinal, conexao).then((resultado) => {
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
                            endereco: v.cliente.endereco,
                            origem: v.origem_tipo,
                            pagamento: v.forma_pagamento.toUpperCase(),
                            vencimento: v.data_vencimento ? new Date(v.data_vencimento).toLocaleDateString('pt-BR') : '',
                            status: v.status,
                            valorFormatado: Number(v.valor_total || 0).toFixed(2).replace('.', ','),
                        }));

                        if (formato === 'pdf') {
                            arquivo = gerarPdfDinamico({
                                companyName: 'Madrugada Caçambas e Materiais para Construção LTDA',
                                title: 'Relatório de Saldos',
                                subtitle: `Registros: ${linhas.length} | Gerado em: ${new Date().toLocaleDateString('pt-BR')}`,
                                columns: COLUNAS_CONTA_RECEBER,
                                rows: linhas,
                                summaryLines: [`Total de vendas: R$ ${totalFormatado}`],
                                fileName: 'relatorio-saldos.pdf',
                            });
                        } 
                        else {
                            arquivo = gerarCsvDinamico(linhas, {
                                columns: COLUNAS_CONTA_RECEBER.map(({ key, label }) => ({ key, label })),
                                separator: ';',
                                fileName: 'relatorio-saldos.csv',
                            });
                        }

                        resposta.setHeader('Content-Type', arquivo.contentType);
                        resposta.setHeader('Content-Disposition', `attachment; filename="${arquivo.fileName}"`);
                        resposta.setHeader('Content-Length', arquivo.buffer.length);
                        resposta.status(200).send(arquivo.buffer);
                    }).catch((erro) => {
                        resposta.status(500).json({
                            "status":false,
                            "mensagem":"Erro ao exportar a Conta a Receber: "+erro.message
                        })
                    });
                }
                else{
                    resposta.status(400).json({
                        "status":false,
                        "mensagem":"Por favor informe alguma informação da Conta a Receber !"
                    });
                }
            }
        }
        catch(error){
            console.error("Erro ao exportar o Saldo", error);
            throw error;
        }
        finally{conexao.release();}
    }
}